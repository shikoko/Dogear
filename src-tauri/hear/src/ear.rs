//! Listens to the microphone, and keeps what it hears in memory until it's written down.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

/// The longest you can talk in one go, in seconds. It takes more memory the longer it is.
pub const LONGEST: f32 = 60.0;

/// What was heard: one number for each moment, `rate` of them a second.
#[derive(Clone, Debug, Default)]
pub struct Heard {
    pub rate: i32,
    pub samples: Vec<f32>,
}

impl Heard {
    pub fn seconds(&self) -> f32 {
        self.samples.len() as f32 / self.rate.max(1) as f32
    }

    /// Adds what came from a microphone with this many channels, as one.
    fn add(&mut self, sound: &[f32], channels: usize) {
        if self.seconds() < LONGEST {
            let channels = channels.max(1);
            self.samples.extend(sound.chunks(channels).map(|each| each.iter().sum::<f32>() / channels as f32));
        }
    }
}

type Kept = Arc<Mutex<Heard>>;

fn open(kept: &Kept) -> MutexGuard<'_, Heard> {
    kept.lock().unwrap_or_else(PoisonError::into_inner)
}

/// It listens for as long as this is there.
pub struct Ear {
    pub microphone: String,
    kept: Kept,
    /// How much of it has been looked at for how loud you are.
    looked: usize,
    broken: Arc<Mutex<Option<String>>>,
    _on: Option<source::On>,
}

impl Ear {
    /// Turns the microphone on, or takes the recording in `DOGEAR_HEAR_FILE` instead.
    pub fn new() -> Result<Self, String> {
        let kept = Kept::default();
        let broken = Arc::default();
        let (microphone, on) = match std::env::var_os("DOGEAR_HEAR_FILE") {
            Some(file) => {
                *open(&kept) = recording(&file)?;
                ("A recording".into(), None)
            }
            None => source::listen(&kept, &broken).map(|(name, on)| (name, Some(on)))?,
        };
        Ok(Self { microphone, kept, looked: 0, broken, _on: on })
    }

    /// How loud it was since the last time you asked, from 0 to 1. None if nothing new was heard.
    pub fn loud(&mut self) -> Option<f32> {
        let heard = open(&self.kept);
        let new = heard.samples.get(self.looked..).filter(|new| !new.is_empty())?;
        self.looked = heard.samples.len();
        Some(loudness(new))
    }

    pub fn seconds(&self) -> f32 {
        open(&self.kept).seconds()
    }

    /// Why it stopped hearing anything, if the microphone was unplugged, say.
    pub fn problem(&self) -> Option<String> {
        self.broken.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }

    pub fn close(self) -> Heard {
        std::mem::take(&mut open(&self.kept))
    }
}

/// From a whisper at 0 to somebody close by at 1. Each step of 10 decibels sounds twice as loud.
fn loudness(samples: &[f32]) -> f32 {
    let power = samples.iter().map(|it| it * it).sum::<f32>() / samples.len().max(1) as f32;
    let decibels = 10.0 * power.max(1e-10).log10();
    ((decibels + 50.0) / 35.0).clamp(0.0, 1.0)
}

fn recording(file: &std::ffi::OsStr) -> Result<Heard, String> {
    let wrong = |problem: hound::Error| format!("The recording can't be read: {problem}");
    let mut reader = hound::WavReader::open(file).map_err(wrong)?;
    let spec = reader.spec();
    let most = f32::from(i16::MAX);
    let samples = reader.samples::<i16>().map(|it| it.map(|it| f32::from(it) / most)).collect::<Result<Vec<_>, _>>();
    let mut heard = Heard { rate: spec.sample_rate as i32, samples: Vec::new() };
    heard.add(&samples.map_err(wrong)?, usize::from(spec.channels));
    Ok(heard)
}

#[cfg(windows)]
mod source {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{ErrorKind, SampleFormat};

    use super::*;

    pub type On = cpal::Stream;

    const NONE: &str = "Windows has no microphone. Plug one in, or choose one in Windows' sound settings.";
    const NOT_ALLOWED: &str = "Windows doesn't let Dogear use the microphone. Open Windows' settings, then Privacy & \
                               security, then Microphone, and turn on Let desktop apps access your microphone.";

    /// The microphone that's chosen in Windows.
    pub fn listen(kept: &Kept, broken: &Arc<Mutex<Option<String>>>) -> Result<(String, On), String> {
        let device = cpal::default_host().default_input_device().ok_or(NONE)?;
        let name = device.description().map(|about| about.name().to_string()).unwrap_or_default();
        let config = device.default_input_config().map_err(in_words)?;
        let channels = usize::from(config.channels());
        *open(kept) = Heard { rate: config.sample_rate() as i32, samples: Vec::new() };
        let to = kept.clone();
        let tell = broken.clone();
        let failed = move |problem: cpal::Error| {
            // It goes on after losing a moment.
            if problem.kind() != ErrorKind::Xrun {
                *tell.lock().unwrap_or_else(PoisonError::into_inner) = Some(in_words(problem));
            }
        };
        let stream = match config.sample_format() {
            SampleFormat::F32 => device.build_input_stream(
                config.config(),
                move |sound: &[f32], _: &_| open(&to).add(sound, channels),
                failed,
                None,
            ),
            SampleFormat::I16 => device.build_input_stream(
                config.config(),
                move |sound: &[i16], _: &_| {
                    let sound: Vec<_> = sound.iter().map(|it| f32::from(*it) / f32::from(i16::MAX)).collect();
                    open(&to).add(&sound, channels);
                },
                failed,
                None,
            ),
            other => return Err(format!("Dogear can't use this microphone: it gives {other}.")),
        };
        let stream = stream.map_err(in_words)?;
        stream.play().map_err(in_words)?;
        Ok((name, stream))
    }

    fn in_words(problem: cpal::Error) -> String {
        match problem.kind() {
            ErrorKind::DeviceNotAvailable => NONE.into(),
            ErrorKind::PermissionDenied => NOT_ALLOWED.into(),
            _ => format!("The microphone doesn't work: {problem}"),
        }
    }
}

#[cfg(not(windows))]
mod source {
    use super::*;

    pub type On = ();

    /// Dogear is for Windows. Elsewhere it's only tried with a recording.
    pub fn listen(_: &Kept, _: &Arc<Mutex<Option<String>>>) -> Result<(String, On), String> {
        Err("Dogear only listens on Windows.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_channels_become_one_and_it_stops_at_the_longest() {
        let mut heard = Heard { rate: 10, samples: Vec::new() };
        heard.add(&[0.2, 0.4, 1.0, 0.0], 2);
        assert!((heard.samples[0] - 0.3).abs() < 1e-6 && (heard.samples[1] - 0.5).abs() < 1e-6);
        heard.add(&[0.0; 2000], 2);
        heard.add(&[0.0; 2000], 2);
        assert_eq!(heard.samples.len(), 1002);
    }

    #[test]
    fn talking_is_louder_than_a_whisper() {
        let at = |loud: f32| loudness(&[loud, -loud, loud, -loud]);
        assert_eq!((at(0.0), at(1.0)), (0.0, 1.0));
        assert!(at(0.001) < 0.05 && at(0.03) > 0.4 && at(0.1) > at(0.03), "{} {}", at(0.001), at(0.03));
        assert_eq!(loudness(&[]), 0.0);
    }
}
