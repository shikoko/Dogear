//! Chooses which of a window's pictures go into a clip, so that it gets a steady number of
//! them however often the window changes.

use std::time::{Duration, Instant};

/// A picture this much too early is taken: it's nearer than the next one.
const EARLY: Duration = Duration::from_millis(5);

pub struct Pace {
    every: Duration,
    next: Option<Instant>,
}

impl Pace {
    pub fn new(rate: u32) -> Self {
        Self { every: Duration::from_secs(1) / rate, next: None }
    }

    /// Whether to take the picture that came now.
    pub fn take(&mut self, now: Instant) -> bool {
        if self.next.is_some_and(|next| now + EARLY < next) {
            return false;
        }
        // Counted from when it was due, not from when it came, or a window that changes 45
        // times a second would give 22 pictures. After a pause it starts again from now.
        let due = self.next.filter(|next| now.saturating_duration_since(*next) < self.every).unwrap_or(now);
        self.next = Some(due + self.every);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// How many pictures of a 10-second recording are taken, of a window that changes this often.
    fn taken(changes: u32) -> usize {
        let (mut pace, zero) = (Pace::new(30), Instant::now());
        (0..changes * 10).filter(|n| pace.take(zero + Duration::from_secs(1) * *n / changes)).count()
    }

    #[test]
    fn a_window_that_changes_often_gives_thirty_a_second() {
        for changes in [30, 31, 37, 45, 50, 59, 60, 75, 100, 144, 240] {
            let count = taken(changes);
            assert!((295..=305).contains(&count), "{changes} changes a second gave {count} pictures");
        }
    }

    #[test]
    fn a_slow_window_gives_every_picture() {
        assert_eq!([taken(5), taken(24)], [50, 240]);
    }

    #[test]
    fn a_pause_isnt_made_up_for() {
        let (mut pace, zero) = (Pace::new(30), Instant::now());
        assert!(pace.take(zero));
        let later = zero + Duration::from_secs(5);
        let after = (0..100).filter(|ms| pace.take(later + Duration::from_millis(*ms))).count();
        assert!(after <= 4, "{after}");
    }
}
