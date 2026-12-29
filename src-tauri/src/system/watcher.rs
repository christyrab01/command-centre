//! Reads something slow on its own thread. Drivers and other programs can
//! take their time to answer, and that must never hold up the main readings.

use std::sync::{
    mpsc::{sync_channel, SyncSender},
    Arc, Mutex,
};

pub struct Watcher<T> {
    ask: SyncSender<()>,
    latest: Arc<Mutex<T>>,
}

impl<T: Clone + Default + Send + 'static> Watcher<T> {
    /// `open` runs on the new thread and returns the function that reads.
    pub fn new<R: FnMut() -> T>(name: &str, open: impl FnOnce() -> R + Send + 'static) -> Self {
        let (ask, asked) = sync_channel(1);
        let latest = Arc::new(Mutex::new(T::default()));
        let shared = latest.clone();
        let _ = std::thread::Builder::new().name(name.into()).spawn(move || {
            let mut read = open();
            while asked.recv().is_ok() {
                let value = read();
                *shared.lock().unwrap() = value;
            }
        });
        Self { ask, latest }
    }

    /// The latest reading, and a request for the next one.
    pub fn read(&self) -> T {
        let _ = self.ask.try_send(());
        self.latest.lock().unwrap().clone()
    }
}
