//! Lets Quit and an update wait for the notes that are still being saved.

use std::sync::{Mutex, MutexGuard, PoisonError, RwLock, RwLockReadGuard, RwLockWriteGuard};

use crate::capture::lock;

#[derive(Default)]
pub struct Saving {
    /// Shared by the notes being saved. Whoever waits for them all needs it alone.
    notes: RwLock<()>,
    clips: Mutex<()>,
}

impl Saving {
    /// Held for as long as a note is being saved. Several can be at once.
    pub fn start(&self) -> RwLockReadGuard<'_, ()> {
        self.notes.read().unwrap_or_else(PoisonError::into_inner)
    }

    /// Held while a clip is made. That takes a lot of the processor, so it's one at a time.
    pub fn one_clip(&self) -> MutexGuard<'_, ()> {
        lock(&self.clips)
    }

    /// Waits until every note has its picture and clip.
    pub fn all_saved(&self) -> RwLockWriteGuard<'_, ()> {
        self.notes.write().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::{Arc, Barrier};
    use std::thread;
    use std::time::Duration;

    use super::*;

    #[test]
    fn quitting_waits_for_every_note() {
        let (saving, saved, begun) =
            (Arc::new(Saving::default()), Arc::new(AtomicU32::new(0)), Arc::new(Barrier::new(3)));
        for _ in 0..2 {
            let (saving, saved, begun) = (saving.clone(), saved.clone(), begun.clone());
            thread::spawn(move || {
                let _saving = saving.start();
                // Both are being saved at the same time, or this never ends.
                begun.wait();
                let _one = saving.one_clip();
                thread::sleep(Duration::from_millis(50));
                saved.fetch_add(1, Ordering::SeqCst);
            });
        }
        begun.wait();
        let _all = saving.all_saved();
        assert_eq!(saved.load(Ordering::SeqCst), 2);
    }
}
