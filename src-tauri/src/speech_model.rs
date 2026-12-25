//! The speech model: NVIDIA's Parakeet, which Dogear downloads when you turn speaking on and deletes when you turn it off.
//! It's in `.speech`, beside the notes.

use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use dogear_copy::server::client;
use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};
use tar::Archive;

use crate::error::{Error, Result};

/// Where it is, and what it has to be. Dogear has its own copy, as the one it was made from changes now and then. The Speech
/// model workflow made it.
pub struct Source<'a> {
    pub address: &'a str,
    pub sum: &'a str,
    /// How many bytes to download.
    pub size: u64,
}

pub const PARAKEET: Source = Source {
    address: "https://github.com/shikoko/dogear/releases/download/speech-1/parakeet-v2.tar.gz",
    sum: "e2b93f5373d1a5334f5689276f54c45acc04f405bedc36ef956e1a67ba4a4a71",
    size: 472_618_590,
};

fn all(root: &Path) -> PathBuf {
    root.join(".speech")
}

/// The folder with the model's files, if it's there. It only gets this name once it's whole.
pub fn folder(root: &Path) -> Option<PathBuf> {
    Some(all(root).join("parakeet-v2")).filter(|folder| folder.is_dir())
}

/// Downloads it and unpacks it on the way. `so_far` is told how many bytes came, and gives false to stop. False if it was
/// stopped.
pub fn download(root: &Path, source: &Source, so_far: impl FnMut(u64) -> bool) -> Result<bool> {
    let coming = all(root).join("coming");
    let result = unpack(&coming, source, so_far).and_then(|whole| {
        if whole {
            fs::rename(&coming, all(root).join("parakeet-v2"))?;
        }
        Ok(whole)
    });
    // What came is of no use without the rest.
    let _ = fs::remove_dir_all(&coming);
    result
}

fn unpack(into: &Path, source: &Source, so_far: impl FnMut(u64) -> bool) -> Result<bool> {
    let _ = fs::remove_dir_all(into);
    fs::create_dir_all(into)?;
    let answer =
        client().map_err(|problem| Error::said(problem.to_string()))?.get(source.address).send().map_err(|_| {
            Error::said("Dogear can't reach GitHub, where the download is. Check your connection and try again.")
        })?;
    if !answer.status().is_success() {
        return Err(Error::said(format!("GitHub didn't give the download ({}). Try again later.", answer.status())));
    }
    let mut coming = Coming { from: answer, sum: Sha256::new(), bytes: 0, so_far, ended: None };
    let unpacked = files(&mut coming, into);
    // The end of the file is only filling, but it's part of the sum.
    let unpacked = unpacked.and_then(|()| io::copy(&mut coming, &mut io::sink()));
    match (coming.ended, unpacked) {
        (Some(Ended::Stopped), _) => return Ok(false),
        (Some(Ended::Lost), _) => return Err(Error::said("The connection was lost during the download. Try again.")),
        (None, unpacked) => unpacked?,
    };
    let sum: String = coming.sum.finalize().iter().map(|byte| format!("{byte:02x}")).collect();
    if sum != source.sum {
        return Err(Error::said("What was downloaded isn't what Dogear expects, so it was deleted. Try again later."));
    }
    Ok(true)
}

fn files(from: impl Read, into: &Path) -> io::Result<()> {
    for file in Archive::new(GzDecoder::new(from)).entries()? {
        let mut file = file?;
        let path = file.path()?.into_owned();
        // Only files, right in the folder, whatever the archive says.
        if let (true, Some(name)) = (file.header().entry_type().is_file(), path.file_name()) {
            io::copy(&mut file, &mut File::create(into.join(name))?)?;
        }
    }
    Ok(())
}

pub fn delete(root: &Path) -> Result<()> {
    match fs::remove_dir_all(all(root)) {
        Err(problem) if problem.kind() != io::ErrorKind::NotFound => Err(problem.into()),
        _ => Ok(()),
    }
}

/// Why a download ended before all of it was there.
#[derive(Clone, Copy)]
enum Ended {
    Stopped,
    Lost,
}

/// What's being downloaded, added up on its way.
struct Coming<R, F> {
    from: R,
    sum: Sha256,
    bytes: u64,
    so_far: F,
    ended: Option<Ended>,
}

impl<R: Read, F: FnMut(u64) -> bool> Read for Coming<R, F> {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        let read = self.from.read(into).inspect_err(|_| self.ended = Some(Ended::Lost))?;
        self.sum.update(&into[..read]);
        self.bytes += read as u64;
        if !(self.so_far)(self.bytes) {
            self.ended = Some(Ended::Stopped);
            return Err(io::Error::other("stopped"));
        }
        Ok(read)
    }
}

#[cfg(test)]
mod tests {
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::thread;

    use flate2::Compression;
    use flate2::write::GzEncoder;

    use super::*;

    /// An archive like the real one, and its sum.
    fn archive() -> (Vec<u8>, String) {
        let mut tar = tar::Builder::new(GzEncoder::new(Vec::new(), Compression::fast()));
        for (name, text) in [("tokens.txt", "a 0\n"), ("deep/encoder.int8.weights", "weights")] {
            let mut header = tar::Header::new_gnu();
            header.set_size(text.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            tar.append_data(&mut header, name, text.as_bytes()).unwrap();
        }
        let bytes = tar.into_inner().unwrap().finish().unwrap();
        let sum = Sha256::digest(&bytes).iter().map(|byte| format!("{byte:02x}")).collect();
        (bytes, sum)
    }

    /// Answers one download with this, and gives its address. `says` is how long it says that is.
    fn serve(status: &'static str, bytes: Vec<u8>, says: usize) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}/model", listener.local_addr().unwrap());
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
            while lines.next().is_some_and(|line| !line.unwrap().is_empty()) {}
            let head = format!("HTTP/1.1 {status}\r\nContent-Length: {says}\r\nConnection: close\r\n\r\n");
            // Someone who stops in the middle doesn't take the rest.
            let _ = stream.write_all(head.as_bytes()).and_then(|()| stream.write_all(&bytes));
        });
        address
    }

    #[test]
    fn it_is_there_once_it_is_whole_and_gone_after_deleting() {
        let root = tempfile::tempdir().unwrap();
        let (bytes, sum) = archive();
        let size = bytes.len() as u64;
        let address = serve("200 OK", bytes, size as usize);
        let mut last = 0;
        let source = Source { address: &address, sum: &sum, size };
        let whole = download(root.path(), &source, |bytes| {
            last = bytes;
            true
        });
        assert!(whole.unwrap() && last == size);
        let there = folder(root.path()).unwrap();
        assert_eq!(fs::read_to_string(there.join("encoder.int8.weights")).unwrap(), "weights");
        assert_eq!(fs::read_dir(there).unwrap().count(), 2);
        delete(root.path()).unwrap();
        assert!(folder(root.path()).is_none());
        delete(root.path()).unwrap();
    }

    #[test]
    fn nothing_is_kept_of_one_that_went_wrong_or_was_stopped() {
        let root = tempfile::tempdir().unwrap();
        let (bytes, sum) = archive();
        let all_of_it = bytes.len();
        let half = bytes[..bytes.len() / 2].to_vec();
        for (status, bytes, says, sum, wrong) in [
            ("200 OK", bytes.clone(), all_of_it, "0000", "isn't what Dogear expects"),
            ("404 Not Found", Vec::new(), 0, sum.as_str(), "404"),
            ("200 OK", half, all_of_it, sum.as_str(), "connection was lost"),
        ] {
            let address = serve(status, bytes, says);
            let problem = download(root.path(), &Source { address: &address, sum, size: 1 }, |_| true).unwrap_err();
            assert!(problem.to_string().contains(wrong), "{problem}");
        }
        let address = serve("200 OK", bytes, all_of_it);
        assert!(!download(root.path(), &Source { address: &address, sum: &sum, size: 1 }, |_| false).unwrap());
        assert!(folder(root.path()).is_none() && fs::read_dir(all(root.path())).unwrap().next().is_none());
    }
}
