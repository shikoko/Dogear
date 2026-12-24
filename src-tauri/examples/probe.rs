//! Records a window for a few seconds without the app, to check recording by itself:
//! `cargo run --example probe -- <part of the title> <folder> [seconds]`
//! With no arguments, lists the apps with a window open.

use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

use dogear_lib::{capture, clip, target};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [title, folder, rest @ ..] = args.as_slice() else {
        for app in target::open_apps() {
            println!("{}", app.exe);
        }
        return Ok(());
    };
    let seconds = rest.first().map_or(Ok(4), |s| s.parse())?;
    let window = windows_capture::window::Window::from_contains_name(title)?;
    let hwnd = window.as_raw_hwnd() as isize;
    println!("place: {:?}", target::place(hwnd));
    let recorder = capture::Recorder::default();
    recorder.follow(hwnd, Duration::from_secs(seconds))?;
    sleep(Duration::from_secs(seconds + 1));

    let pressed = Instant::now();
    let (frames, length) = recorder.clip(hwnd, pressed);
    let bytes: usize = frames.iter().map(|f| f.jpeg.len()).sum();
    println!("{} pictures over {length:?}, {} KB in memory", frames.len(), bytes / 1024);
    let still = capture::still(hwnd)?;
    println!("still {}x{} in {:?}", still.width, still.height, pressed.elapsed());
    recorder.stop();

    let folder = Path::new(folder);
    std::fs::create_dir_all(folder)?;
    image::save_buffer(folder.join("still.png"), &still.rgba, still.width, still.height, image::ColorType::Rgba8)?;
    let began = Instant::now();
    clip::write(&frames, length, &folder.join("clip.mp4"))?;
    println!("clip made in {:?}", began.elapsed());
    for (number, (before, jpeg)) in clip::pictures(&frames, length).iter().enumerate() {
        std::fs::write(folder.join(format!("{number}-{:.1}s.jpg", before.as_secs_f64())), jpeg)?;
    }
    Ok(())
}
