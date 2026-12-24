//! Records one window at a time: a small picture several times a second into the ring, and a
//! full-size one when asked.

use std::sync::mpsc::{Receiver, SyncSender, TrySendError, sync_channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use fast_image_resize::images::{Image, ImageRef};
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use jpeg_encoder::{ColorType, Encoder};
use windows_capture::capture::{CaptureControl, Context, GraphicsCaptureApiError, GraphicsCaptureApiHandler};
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::{GraphicsCaptureApi, InternalCaptureControl};
use windows_capture::settings::{
    ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings, GraphicsCaptureItemType,
    MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
};
use windows_capture::window::Window;

use crate::error::{Error, Result};
use crate::gpu::{Coming, Fetcher};
use crate::pace::Pace;
use crate::ring::{ClipFrame, Ring};

/// Pictures a second in a clip: enough to see how something moved.
pub const RATE: u32 = 30;
/// Windows holds back pictures that come sooner than this after the last. It's well under what
/// `RATE` needs, as a window seldom changes exactly on time. `Pace` chooses from what's left.
const SOONEST: Duration = Duration::from_millis(10);
/// How long a clip goes on after the shortcut.
pub const AFTER: Duration = Duration::from_secs(3);
/// The most a clip's picture measures. Text in an app stays readable at this size.
const WIDEST: u32 = 1280;
const TALLEST: u32 = 960;

/// How many pictures can wait to be compressed. `Fetcher` never has more than this on their way.
const WAITING: usize = 4;

/// A full-size picture of the window.
pub struct Still {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

/// The size a picture gets in a clip: within the limits, the same shape, and even, which
/// video needs.
pub fn clip_size(width: u32, height: u32) -> (u32, u32) {
    let scale = f64::min(1.0, f64::min(f64::from(WIDEST) / f64::from(width), f64::from(TALLEST) / f64::from(height)));
    let even = |side: u32| (((f64::from(side) * scale) / 2.0).round() as u32 * 2).max(2);
    (even(width), even(height))
}

fn failed(problem: impl ToString) -> Error {
    Error::Capture(problem.to_string())
}

fn small(resizer: &mut Resizer, rgba: &[u8], width: u32, height: u32) -> Result<Image<'static>> {
    let (small_width, small_height) = clip_size(width, height);
    let from = ImageRef::new(width, height, rgba, PixelType::U8x4).map_err(failed)?;
    let mut to = Image::new(small_width, small_height, PixelType::U8x4);
    let how = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Bilinear)).use_alpha(false);
    resizer.resize(&from, &mut to, &how).map_err(failed)?;
    Ok(to)
}

fn jpeg(picture: &Image) -> Result<Arc<[u8]>> {
    let mut jpeg = Vec::with_capacity(160 * 1024);
    Encoder::new(&mut jpeg, 80)
        .encode(picture.buffer(), picture.width() as u16, picture.height() as u16, ColorType::Rgba)
        .map_err(failed)?;
    Ok(Arc::from(jpeg))
}

pub fn small_jpeg(resizer: &mut Resizer, rgba: &[u8], width: u32, height: u32) -> Result<Arc<[u8]>> {
    jpeg(&small(resizer, rgba, width, height)?)
}

type Taken = (Instant, Coming);

/// Waits for the pictures and compresses them on a thread of its own: Windows only gives the next
/// picture once the last one is let go.
fn compress(ring: Arc<Mutex<Ring>>) -> Result<SyncSender<Taken>> {
    let (send, receive): (_, Receiver<Taken>) = sync_channel(WAITING);
    thread::Builder::new().name("compress".into()).spawn(move || {
        // It ends when the recording does. A picture that can't be compressed is left out.
        let mut resizer = Resizer::new();
        for (at, coming) in receive {
            let jpeg = coming.read().and_then(|(rgba, width, height)| small_jpeg(&mut resizer, &rgba, width, height));
            if let Ok(jpeg) = jpeg {
                lock(&ring).push(at, jpeg);
            }
        }
    })?;
    Ok(send)
}

enum Job {
    /// Keep the last few seconds.
    Follow { taken: SyncSender<Taken>, fetcher: Option<Fetcher>, pace: Pace, ring: Arc<Mutex<Ring>> },
    /// Send one full-size picture, then stop.
    Once(SyncSender<Still>),
}

struct Grabber {
    job: Job,
}

impl GraphicsCaptureApiHandler for Grabber {
    type Flags = Job;
    type Error = Error;

    fn new(context: Context<Job>) -> Result<Self> {
        Ok(Self { job: context.flags })
    }

    fn on_frame_arrived(&mut self, frame: &mut Frame, control: InternalCaptureControl) -> Result<()> {
        let now = Instant::now();
        let size = (frame.width(), frame.height());
        match &mut self.job {
            Job::Follow { taken, fetcher, pace, .. } => {
                if !pace.take(now) {
                    return Ok(());
                }
                // The window can change its size.
                if fetcher.as_ref().is_none_or(|it| it.size != size) {
                    let least = clip_size(size.0, size.1);
                    *fetcher = Some(Fetcher::new(frame.device(), frame.device_context(), size, least)?);
                }
                // With too many on their way, this one is left out.
                if let Some(coming) = fetcher.as_ref().and_then(|it| it.ask(frame.as_raw_texture()))
                    && let Err(TrySendError::Disconnected(_)) = taken.try_send((now, coming))
                {
                    return Err(failed("the pictures couldn't be kept"));
                }
            }
            Job::Once(send) => {
                let buffer = frame.buffer().map_err(failed)?;
                let mut pixels = Vec::new();
                let rgba = buffer.as_nopadding_buffer(&mut pixels).to_vec();
                // Nobody waiting any more is fine: it took too long.
                let _ = send.try_send(Still { width: size.0, height: size.1, rgba });
                control.stop();
            }
        }
        Ok(())
    }

    fn on_closed(&mut self) -> Result<()> {
        if let Job::Follow { ring, .. } = &self.job {
            lock(ring).end(Instant::now());
        }
        Ok(())
    }
}

type Control = CaptureControl<Grabber, Error>;

fn watch(hwnd: isize, job: Job) -> Result<Control> {
    // The yellow border Windows draws around a recorded window, where it can be turned off.
    let border = if GraphicsCaptureApi::is_border_settings_supported().unwrap_or(false) {
        DrawBorderSettings::WithoutBorder
    } else {
        DrawBorderSettings::Default
    };
    let rate = match job {
        Job::Follow { .. } if GraphicsCaptureApi::is_minimum_update_interval_supported().unwrap_or(false) => {
            MinimumUpdateIntervalSettings::Custom(SOONEST)
        }
        _ => MinimumUpdateIntervalSettings::Default,
    };
    let settings = Settings::new(
        Window::from_raw_hwnd(hwnd as *mut _),
        CursorCaptureSettings::WithCursor,
        border,
        SecondaryWindowSettings::Default,
        rate,
        DirtyRegionSettings::Default,
        ColorFormat::Rgba8,
        job,
    );
    Grabber::start_free_threaded(settings).map_err(|problem| match problem {
        GraphicsCaptureApiError::ItemConvertFailed => Error::Refused,
        problem => failed(problem),
    })
}

/// A full-size picture of the window as it is now.
pub fn still(hwnd: isize) -> Result<Still> {
    let (send, receive) = sync_channel(1);
    let control = watch(hwnd, Job::Once(send))?;
    let still = receive.recv_timeout(Duration::from_millis(1500));
    let _ = control.stop();
    still.map_err(|_| Error::Capture("it didn't show anything to record".into()))
}

struct Session {
    hwnd: isize,
    control: Control,
    ring: Arc<Mutex<Ring>>,
}

/// The recording that's running, if one is.
#[derive(Default)]
pub struct Recorder {
    session: Mutex<Option<Session>>,
}

impl Recorder {
    /// Records this window, instead of any other. Already recording it is fine. It keeps the
    /// last `span`, and enough for what comes after the shortcut. If it can't, what was there stays.
    pub fn follow(&self, hwnd: isize, span: Duration) -> Result<()> {
        let mut session = lock(&self.session);
        if session.as_ref().is_some_and(|s| s.hwnd == hwnd && !s.control.is_finished()) {
            return Ok(());
        }
        // Asked first: it's tried again and again while an app opens, and starting a recording takes far more.
        let window = Window::from_raw_hwnd(hwnd as *mut _);
        TryInto::<GraphicsCaptureItemType>::try_into(window).map_err(|_| Error::Refused)?;
        let ring = Arc::new(Mutex::new(Ring::new(span + AFTER)));
        let taken = compress(ring.clone())?;
        let job = Job::Follow { taken, fetcher: None, pace: Pace::new(RATE), ring: ring.clone() };
        let control = watch(hwnd, job)?;
        end(session.replace(Session { hwnd, control, ring }));
        Ok(())
    }

    /// Stops, and forgets what was recorded.
    pub fn stop(&self) {
        end(lock(&self.session).take());
    }

    /// The window being recorded. None once it has closed.
    pub fn window(&self) -> Option<isize> {
        lock(&self.session).as_ref().filter(|s| !s.control.is_finished()).map(|s| s.hwnd)
    }

    /// The newest picture of the window being recorded.
    pub fn latest(&self) -> Option<Arc<[u8]>> {
        lock(&self.session).as_ref().and_then(|session| lock(&session.ring).latest())
    }

    /// What's recorded of this window, for a note.
    pub fn recorded(&self, hwnd: isize) -> Option<Recorded> {
        lock(&self.session)
            .as_ref()
            .filter(|session| session.hwnd == hwnd)
            .map(|session| Recorded(session.ring.clone()))
    }
}

/// The last seconds of a window. A note holds on to them, so they're still there if the app closes or
/// you go elsewhere before the note has its clip.
#[derive(Clone)]
pub struct Recorded(Arc<Mutex<Ring>>);

impl Recorded {
    /// The last seconds, up to `now`, and how long that is.
    pub fn clip(&self, now: Instant, span: Duration) -> (Vec<ClipFrame>, Duration) {
        lock(&self.0).clip(now, span)
    }
}

fn end(session: Option<Session>) {
    if let Some(session) = session {
        lock(&session.ring).end(Instant::now());
        let _ = session.control.stop();
    }
}

/// A lock that a panic elsewhere doesn't take the app down with.
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clips_are_small_even_and_the_same_shape() {
        assert_eq!(clip_size(3840, 2160), (1280, 720));
        assert_eq!(clip_size(1081, 1921), (540, 960));
        assert_eq!(clip_size(801, 601), (802, 602));
        assert_eq!(clip_size(1, 1), (2, 2));
    }

    #[test]
    fn a_picture_becomes_a_small_jpeg() {
        let rgba = [200u8, 40, 10, 255].repeat(2000 * 1000);
        let jpeg = small_jpeg(&mut Resizer::new(), &rgba, 2000, 1000).unwrap();
        let read = image::load_from_memory(&jpeg).unwrap().to_rgb8();
        assert_eq!(read.dimensions(), (1280, 640));
        let pixel = read.get_pixel(600, 300).0;
        assert!(pixel[0].abs_diff(200) < 6 && pixel[1].abs_diff(40) < 6 && pixel[2].abs_diff(10) < 6, "{pixel:?}");
    }
}
