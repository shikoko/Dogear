//! Records a window for a few seconds without the app, to check recording by itself:
//! `cargo run --example probe -- <title, or part of it> <folder> [seconds]`
//! With no arguments, lists the apps with a window open.
//!
//! It takes a full-size picture before, during and after recording. With the frame rate showing
//! in a game, comparing them says whether recording slows it down.

use std::error::Error;
use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

use dogear_lib::{capture, clip, target};
use windows_capture::window::Window;

/// The one window with this title, or else the only one with this in its title. Never a guess:
/// the wrong window could be a private one.
fn find(title: &str) -> Result<isize, Box<dyn Error>> {
    let titled = |window: &Window| Some((window.title().ok()?, window.as_raw_hwnd() as isize));
    let all: Vec<(String, isize)> = Window::enumerate()?.iter().filter_map(titled).collect();
    let exact: Vec<_> = all.iter().filter(|(name, _)| name.trim() == title.trim()).collect();
    let part: Vec<_> = all.iter().filter(|(name, _)| name.contains(title)).collect();
    match if exact.is_empty() { part } else { exact }.as_slice() {
        [(name, hwnd)] => {
            println!("window: {name:?}");
            Ok(*hwnd)
        }
        [] => Err("No window has that in its title.".into()),
        several => Err(format!("{} windows match. Give the whole title.", several.len()).into()),
    }
}

fn still(hwnd: isize, path: &Path) -> Result<(), Box<dyn Error>> {
    let began = Instant::now();
    let still = capture::still(hwnd)?;
    println!("still {}x{} in {:?}", still.width, still.height, began.elapsed());
    image::save_buffer(path, &still.rgba, still.width, still.height, image::ColorType::Rgba8)?;
    Ok(())
}

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [title, folder, rest @ ..] = args.as_slice() else {
        let mut apps: Vec<String> = target::open_apps().into_iter().map(|window| window.exe).collect();
        apps.dedup();
        println!("{}", apps.join("\n"));
        return Ok(());
    };
    let seconds = rest.first().map_or(Ok(4), |s| s.parse())?;
    let hwnd = find(title)?;
    println!("place: {:?}", target::place(hwnd));
    let folder = Path::new(folder);
    std::fs::create_dir_all(folder)?;
    still(hwnd, &folder.join("before.png"))?;
    sleep(Duration::from_secs(2));

    let recorder = capture::Recorder::default();
    recorder.follow(hwnd, Duration::from_secs(seconds))?;
    sleep(Duration::from_secs(seconds + 1));
    let (frames, length) = recorder
        .recorded(hwnd)
        .map(|recorded| recorded.clip(Instant::now(), Duration::from_secs(seconds)))
        .unwrap_or_default();
    let bytes: usize = frames.iter().map(|f| f.jpeg.len()).sum();
    println!("{} pictures over {length:?}, {} KB in memory", frames.len(), bytes / 1024);
    still(hwnd, &folder.join("during.png"))?;
    recorder.stop();
    sleep(Duration::from_secs(3));
    still(hwnd, &folder.join("after.png"))?;

    let began = Instant::now();
    clip::write(&frames, length, &folder.join("clip.mp4"))?;
    println!("clip made in {:?}", began.elapsed());
    for (number, (_, jpeg)) in clip::pictures(&frames, length, Duration::ZERO).iter().enumerate() {
        std::fs::write(folder.join(format!("{number}.jpg")), jpeg)?;
    }
    Ok(())
}
