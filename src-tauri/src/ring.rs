//! The last few seconds of a window, kept in memory only: each new picture pushes the
//! oldest out, and nothing reaches the disk unless a note is made.

use std::collections::VecDeque;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// One picture of the window, already small and compressed.
#[derive(Clone, Debug)]
pub struct Shot {
    pub at: Instant,
    pub jpeg: Arc<[u8]>,
}

/// A picture in a clip, by how far into the clip it comes.
#[derive(Clone, Debug)]
pub struct ClipFrame {
    pub offset: Duration,
    pub jpeg: Arc<[u8]>,
}

#[derive(Debug)]
pub struct Ring {
    span: Duration,
    shots: VecDeque<Shot>,
    /// When the recording ended, if it has.
    ended: Option<Instant>,
}

impl Ring {
    pub fn new(span: Duration) -> Self {
        Self { span, shots: VecDeque::new(), ended: None }
    }

    /// The recording is over. A clip doesn't go on after this.
    pub fn end(&mut self, at: Instant) {
        self.ended.get_or_insert(at);
    }

    pub fn push(&mut self, at: Instant, jpeg: Arc<[u8]>) {
        self.shots.push_back(Shot { at, jpeg });
        // Windows only sends a picture when something in the window changes. So one picture
        // from before the span stays: it's what the window looked like when the span began.
        while self.shots.get(1).is_some_and(|second| at.duration_since(second.at) >= self.span) {
            self.shots.pop_front();
        }
    }

    /// The newest picture.
    pub fn latest(&self) -> Option<Arc<[u8]>> {
        self.shots.back().map(|shot| shot.jpeg.clone())
    }

    /// The clip that ends at `now`, at most `span` long, and how long it is. It's shorter if the
    /// recording ended before that.
    pub fn clip(&self, now: Instant, span: Duration) -> (Vec<ClipFrame>, Duration) {
        let begins = now.checked_sub(span);
        let until = self.ended.map_or(now, |ended| ended.min(now));
        let held = |shot: &Shot| begins.is_some_and(|begins| shot.at <= begins);
        // Of the pictures from before the span, only the newest was still showing.
        let first = self.shots.iter().rposition(held).unwrap_or(0);
        let shots: Vec<&Shot> = self.shots.iter().skip(first).filter(|shot| shot.at <= until).collect();
        let Some(oldest) = shots.first() else { return (Vec::new(), Duration::ZERO) };
        let start = begins.map_or(oldest.at, |begins| begins.max(oldest.at));
        // None if it had ended before the clip begins.
        let Some(length) = until.checked_duration_since(start) else { return (Vec::new(), Duration::ZERO) };
        let frames = shots
            .iter()
            .map(|shot| ClipFrame { offset: shot.at.saturating_duration_since(start), jpeg: shot.jpeg.clone() })
            .collect();
        (frames, length)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ring(seconds: u64, times: &[u64]) -> (Ring, Instant) {
        let zero = Instant::now();
        let mut ring = Ring::new(Duration::from_secs(seconds));
        for ms in times {
            ring.push(zero + Duration::from_millis(*ms), Arc::from(ms.to_string().into_bytes()));
        }
        (ring, zero)
    }

    fn names(frames: &[ClipFrame]) -> Vec<(u128, String)> {
        frames.iter().map(|f| (f.offset.as_millis(), String::from_utf8_lossy(&f.jpeg).into_owned())).collect()
    }

    #[test]
    fn a_short_recording_is_kept_whole() {
        let (ring, zero) = ring(10, &[0, 500, 1000]);
        let (frames, length) = ring.clip(zero + Duration::from_millis(1500), ring.span);
        assert_eq!(names(&frames), [(0, "0".into()), (500, "500".into()), (1000, "1000".into())]);
        assert_eq!(length.as_millis(), 1500);
    }

    #[test]
    fn old_pictures_go_but_the_one_showing_when_the_clip_begins_stays() {
        let (ring, zero) = ring(2, &[0, 1000, 2500, 4000]);
        let (frames, length) = ring.clip(zero + Duration::from_millis(4000), ring.span);
        assert_eq!(names(&frames), [(0, "1000".into()), (500, "2500".into()), (2000, "4000".into())]);
        assert_eq!(length.as_millis(), 2000);
    }

    #[test]
    fn a_window_that_stopped_changing_still_gives_a_full_clip() {
        let (ring, zero) = ring(2, &[0, 100]);
        let (frames, length) = ring.clip(zero + Duration::from_secs(60), ring.span);
        assert_eq!(names(&frames), [(0, "100".into())]);
        assert_eq!(length.as_millis(), 2000);
    }

    #[test]
    fn a_clip_stops_where_the_recording_ended() {
        let (mut ring, zero) = ring(13, &[0, 4000, 10_500, 11_000]);
        let at = |ms| zero + Duration::from_millis(ms);
        ring.end(at(11_200));
        ring.end(at(12_000));
        // Ten seconds before the shortcut and three after it, of which the app was only open for 1.2.
        let (frames, length) = ring.clip(at(13_000), Duration::from_secs(13));
        assert_eq!((frames.len(), length.as_millis()), (4, 11_200));
        assert_eq!(ring.clip(at(10_000), Duration::from_secs(10)).1.as_millis(), 10_000);
        assert!(ring.clip(at(30_000), Duration::from_secs(10)).0.is_empty());
    }

    #[test]
    fn memory_stays_bounded() {
        let times: Vec<u64> = (0..5000).map(|n| n * 80).collect();
        let (ring, _) = ring(10, &times);
        assert!(ring.shots.len() <= 127, "{} pictures kept", ring.shots.len());
    }

    #[test]
    fn nothing_recorded_gives_no_clip() {
        let (ring, zero) = ring(10, &[]);
        assert!(ring.clip(zero, ring.span).0.is_empty());
    }
}
