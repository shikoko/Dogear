//! Brings a window's pictures out of the graphics card without waiting for it. A game keeps the card
//! so busy that a full picture takes longer to come than there is until the next one. So the card
//! makes each picture smaller first, and several can be on their way at once. Like target.rs, this
//! talks to Windows directly, which needs unsafe code.
#![allow(unsafe_code)]

use std::slice;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::thread;
use std::time::{Duration, Instant};

use windows::Win32::Graphics::Direct3D11::{
    D3D11_BIND_RENDER_TARGET, D3D11_BIND_SHADER_RESOURCE, D3D11_BOX, D3D11_CPU_ACCESS_READ, D3D11_MAP_FLAG_DO_NOT_WAIT,
    D3D11_MAP_READ, D3D11_MAPPED_SUBRESOURCE, D3D11_RESOURCE_MISC_GENERATE_MIPS, D3D11_TEXTURE2D_DESC,
    D3D11_USAGE_DEFAULT, D3D11_USAGE_STAGING, ID3D11Device, ID3D11DeviceContext, ID3D11Multithread,
    ID3D11ShaderResourceView, ID3D11Texture2D,
};
use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_R8G8B8A8_UNORM, DXGI_SAMPLE_DESC};
use windows::Win32::Graphics::Dxgi::DXGI_ERROR_WAS_STILL_DRAWING;
use windows::core::Interface;

use crate::error::{Error, Result};

/// How many pictures can be on their way at once. Each takes a few megabytes.
const AT_ONCE: usize = 4;
/// How often to ask whether a picture has come.
const ASK_EVERY: Duration = Duration::from_millis(2);
/// A picture that takes longer than this isn't coming.
const TOO_LONG: Duration = Duration::from_secs(1);

fn failed(problem: impl ToString) -> Error {
    Error::Capture(problem.to_string())
}

/// How often a picture can be halved without getting smaller than it's needed.
fn halvings((width, height): (u32, u32), (least_width, least_height): (u32, u32)) -> u32 {
    let fits = |times: &u32| width >> times >= least_width.max(1) && height >> times >= least_height.max(1);
    (1..16).take_while(fits).last().unwrap_or(0)
}

/// Takes pictures of one size from the card.
pub struct Fetcher {
    context: ID3D11DeviceContext,
    /// The size of the pictures it takes.
    pub size: (u32, u32),
    /// The size they come out with.
    smaller: (u32, u32),
    /// Where the card halves them, if they're large enough, and how often.
    halved: Option<(ID3D11Texture2D, ID3D11ShaderResourceView, u32)>,
    free: Receiver<ID3D11Texture2D>,
    back: Sender<ID3D11Texture2D>,
}

impl Fetcher {
    /// The pictures come out with at least the size `least`, or as they are if they're smaller.
    pub fn new(
        device: &ID3D11Device,
        context: &ID3D11DeviceContext,
        size: (u32, u32),
        least: (u32, u32),
    ) -> Result<Self> {
        let times = halvings(size, least);
        let smaller = (size.0 >> times, size.1 >> times);
        let halved = if times == 0 { None } else { Some(halving(device, size, times)?) };
        // The pictures are read on another thread than the one that asks for them.
        let threads: ID3D11Multithread = context.cast().map_err(failed)?;
        // SAFETY: a call on a living object. What it gives back is how it was before.
        let _ = unsafe { threads.SetMultithreadProtected(true) };
        let (back, free) = channel();
        for _ in 0..AT_ONCE {
            back.send(readable(device, smaller)?).map_err(failed)?;
        }
        Ok(Self { context: context.clone(), size, smaller, halved, free, back })
    }

    /// Asks for this picture. `None` if too many are still on their way. The picture must be of this
    /// fetcher's size, with 4 bytes for each pixel, and on the same device.
    pub fn ask(&self, picture: &ID3D11Texture2D) -> Option<Coming> {
        let to = self.free.try_recv().ok()?;
        let whole = |(width, height)| D3D11_BOX { left: 0, top: 0, front: 0, right: width, bottom: height, back: 1 };
        // SAFETY: all of these are living objects of the same device, and the boxes are within them.
        unsafe {
            if let Some((texture, view, times)) = &self.halved {
                self.context.CopySubresourceRegion(texture, 0, 0, 0, 0, picture, 0, Some(&whole(self.size)));
                self.context.GenerateMips(view);
                self.context.CopySubresourceRegion(&to, 0, 0, 0, 0, texture, *times, None);
            } else {
                self.context.CopySubresourceRegion(&to, 0, 0, 0, 0, picture, 0, Some(&whole(self.size)));
            }
            // Or the card may not start until there's more to do.
            self.context.Flush();
        }
        Some(Coming { context: self.context.clone(), texture: to, size: self.smaller, back: self.back.clone() })
    }
}

/// A picture that's on its way from the card.
pub struct Coming {
    context: ID3D11DeviceContext,
    texture: ID3D11Texture2D,
    size: (u32, u32),
    back: Sender<ID3D11Texture2D>,
}

impl Coming {
    /// Waits until it's here. Gives its pixels, width and height.
    pub fn read(self) -> Result<(Vec<u8>, u32, u32)> {
        let began = Instant::now();
        let mut here = D3D11_MAPPED_SUBRESOURCE::default();
        loop {
            // It doesn't wait inside this call, as that would hold up the next picture.
            let wait = D3D11_MAP_FLAG_DO_NOT_WAIT.0 as u32;
            // SAFETY: the texture was made for reading, and `here` outlives the call.
            match unsafe { self.context.Map(&self.texture, 0, D3D11_MAP_READ, wait, Some(&mut here)) } {
                Ok(()) => break,
                Err(e) if e.code() == DXGI_ERROR_WAS_STILL_DRAWING && began.elapsed() < TOO_LONG => {
                    thread::sleep(ASK_EVERY);
                }
                Err(e) => return Err(failed(e)),
            }
        }
        let (width, height) = self.size;
        let (row, step) = (width as usize * 4, here.RowPitch as usize);
        let mut pixels = Vec::with_capacity(row * height as usize);
        for y in 0..height as usize {
            // SAFETY: Windows gives `height` rows, `step` bytes apart, each at least `row` long, until Unmap.
            pixels.extend_from_slice(unsafe { slice::from_raw_parts(here.pData.cast::<u8>().add(y * step), row) });
        }
        // SAFETY: it was mapped above, and nothing points into it any more.
        unsafe { self.context.Unmap(&self.texture, 0) };
        Ok((pixels, width, height))
    }
}

impl Drop for Coming {
    fn drop(&mut self) {
        // Nobody needs it any more if the recording has ended.
        let _ = self.back.send(self.texture.clone());
    }
}

fn described((width, height): (u32, u32)) -> D3D11_TEXTURE2D_DESC {
    D3D11_TEXTURE2D_DESC {
        Width: width,
        Height: height,
        MipLevels: 1,
        ArraySize: 1,
        Format: DXGI_FORMAT_R8G8B8A8_UNORM,
        SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
        ..D3D11_TEXTURE2D_DESC::default()
    }
}

fn texture(device: &ID3D11Device, described: &D3D11_TEXTURE2D_DESC) -> Result<ID3D11Texture2D> {
    let mut made = None;
    // SAFETY: both pointers outlive the call.
    unsafe { device.CreateTexture2D(described, None, Some(&mut made)) }.map_err(failed)?;
    made.ok_or_else(|| failed("the graphics card gave no room for a picture"))
}

/// Room for a picture that the app can read.
fn readable(device: &ID3D11Device, size: (u32, u32)) -> Result<ID3D11Texture2D> {
    let read = D3D11_CPU_ACCESS_READ.0 as u32;
    texture(device, &D3D11_TEXTURE2D_DESC { Usage: D3D11_USAGE_STAGING, CPUAccessFlags: read, ..described(size) })
}

/// Room on the card for a picture and its halves.
fn halving(
    device: &ID3D11Device,
    size: (u32, u32),
    times: u32,
) -> Result<(ID3D11Texture2D, ID3D11ShaderResourceView, u32)> {
    let made = texture(
        device,
        &D3D11_TEXTURE2D_DESC {
            MipLevels: times + 1,
            Usage: D3D11_USAGE_DEFAULT,
            BindFlags: (D3D11_BIND_RENDER_TARGET.0 | D3D11_BIND_SHADER_RESOURCE.0) as u32,
            MiscFlags: D3D11_RESOURCE_MISC_GENERATE_MIPS.0 as u32,
            ..described(size)
        },
    )?;
    let mut view = None;
    // SAFETY: the texture is a living object of this device, and `view` outlives the call.
    unsafe { device.CreateShaderResourceView(&made, None, Some(&mut view)) }.map_err(failed)?;
    Ok((made, view.ok_or_else(|| failed("the graphics card can't make pictures smaller"))?, times))
}

#[cfg(test)]
mod tests {
    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_WARP;
    use windows::Win32::Graphics::Direct3D11::{
        D3D11_CREATE_DEVICE_FLAG, D3D11_SDK_VERSION, D3D11_SUBRESOURCE_DATA, D3D11CreateDevice,
    };

    use super::*;

    #[test]
    fn a_picture_is_halved_as_often_as_it_can_be() {
        assert_eq!(halvings((3840, 2160), (1280, 720)), 1);
        assert_eq!(halvings((5120, 2880), (1280, 720)), 2);
        assert_eq!([halvings((2560, 1080), (1280, 540)), halvings((1920, 1080), (1280, 720))], [1, 0]);
        assert_eq!(halvings((1, 1), (2, 2)), 0);
    }

    /// Windows' own graphics card made of software, which every PC has.
    fn card() -> (ID3D11Device, ID3D11DeviceContext) {
        let (mut device, mut context) = (None, None);
        let (none, no_flags) = (HMODULE::default(), D3D11_CREATE_DEVICE_FLAG(0));
        // SAFETY: the pointers outlive the call.
        unsafe {
            let version = D3D11_SDK_VERSION;
            D3D11CreateDevice(
                None,
                D3D_DRIVER_TYPE_WARP,
                none,
                no_flags,
                None,
                version,
                Some(&mut device),
                None,
                Some(&mut context),
            )
            .unwrap();
        }
        (device.unwrap(), context.unwrap())
    }

    /// Red on the left half, and blue on the right.
    fn two_colours(device: &ID3D11Device, (width, height): (u32, u32)) -> ID3D11Texture2D {
        let colour = |x| if x < width / 2 { [200u8, 0, 0, 255] } else { [0, 0, 100, 255] };
        let pixels: Vec<u8> = (0..height).flat_map(|_| (0..width).flat_map(colour)).collect();
        let first =
            D3D11_SUBRESOURCE_DATA { pSysMem: pixels.as_ptr().cast(), SysMemPitch: width * 4, ..Default::default() };
        let mut made = None;
        // SAFETY: the pixels are copied before the call ends.
        unsafe { device.CreateTexture2D(&described((width, height)), Some(&first), Some(&mut made)) }.unwrap();
        made.unwrap()
    }

    #[test]
    fn a_picture_comes_out_smaller_and_the_same() {
        let (device, context) = card();
        for (size, out) in [((400, 200), (200, 100)), ((130, 70), (130, 70))] {
            let fetcher = Fetcher::new(&device, &context, size, (128, 64)).unwrap();
            let picture = two_colours(&device, size);
            let coming: Vec<Coming> = (0..AT_ONCE).map(|_| fetcher.ask(&picture).unwrap()).collect();
            assert!(fetcher.ask(&picture).is_none(), "no more fit");
            // Read on another thread, as when recording.
            let read = thread::spawn(move || coming.into_iter().map(|it| it.read().unwrap()).collect::<Vec<_>>());
            for (pixels, width, height) in read.join().unwrap() {
                assert_eq!((width, height, pixels.len() as u32), (out.0, out.1, out.0 * out.1 * 4));
                let at = |x: u32| &pixels[(((height / 2) * width + x) * 4) as usize..][..4];
                assert_eq!([at(3), at(width - 3)], [[200, 0, 0, 255], [0, 0, 100, 255]]);
            }
            assert!(fetcher.ask(&picture).is_some(), "there's room again");
        }
    }
}
