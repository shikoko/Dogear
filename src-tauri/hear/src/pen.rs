//! Writes down what was said, with NVIDIA's Parakeet model.

use sherpa_onnx::{OfflineRecognizer, OfflineRecognizerConfig, OfflineTransducerModelConfig};

use crate::ear::Heard;

/// How much more likely a name is than another word that sounds the same. At 3 it never wrote a name that nobody said, in 72
/// spoken sentences. At 4 it did once, and at 5 nine times.
const NAMES: f32 = 3.0;
/// More of them make it slower, and more likely to hear one that wasn't said.
const MOST_NAMES: usize = 200;
/// With less than this, the model makes up a word like "Yeah".
const SHORTEST: f32 = 0.4;

pub struct Pen(OfflineRecognizer);

impl Pen {
    /// Loads the model from the folder that the program runs in, which takes about 2 seconds. The files have no folder in
    /// front, as the name of your own folder can have letters that the library can't open.
    pub fn load() -> Result<Self, String> {
        let file = |name: &str| Some(name.to_string());
        let mut config = OfflineRecognizerConfig::default();
        let model = &mut config.model_config;
        model.transducer = OfflineTransducerModelConfig {
            encoder: file("encoder.int8.onnx"),
            decoder: file("decoder.int8.onnx"),
            joiner: file("joiner.int8.onnx"),
        };
        model.tokens = file("tokens.txt");
        model.bpe_vocab = file("bpe.vocab");
        model.modeling_unit = Some("bpe".into());
        model.model_type = Some("nemo_transducer".into());
        let cores = std::thread::available_parallelism().map_or(4, usize::from);
        model.num_threads = if cores > 4 { 4 } else { 2 };
        // The other way of choosing words can't be told names.
        config.decoding_method = Some("modified_beam_search".into());
        config.hotwords_score = NAMES;
        OfflineRecognizer::create(&config).map(Self).ok_or_else(|| {
            "What Dogear downloaded for speech can't be opened. In the settings, turn speaking off and on again.".into()
        })
    }

    pub fn write(&self, heard: &Heard, names: &[String]) -> String {
        if heard.seconds() < SHORTEST {
            return String::new();
        }
        let stream = self.0.create_stream_with_hotwords(&one_line(names));
        stream.accept_waveform(heard.rate, &heard.samples);
        self.0.decode(&stream);
        stream.get_result().map(|result| result.text.trim().to_string()).unwrap_or_default()
    }
}

/// The names as the library wants them, with a / between them. Its other signs, like : and #, can't be in one.
fn one_line(names: &[String]) -> String {
    let plain = |name: &String| {
        let kept: String = name.chars().map(|c| if c.is_alphanumeric() || c == '\'' { c } else { ' ' }).collect();
        kept.split_whitespace().collect::<Vec<_>>().join(" ")
    };
    let known = names.iter().map(plain).filter(|name| name.len() > 1 && name.is_ascii());
    known.take(MOST_NAMES).collect::<Vec<_>>().join("/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_have_nothing_in_them_that_the_library_reads_as_a_sign() {
        let names = ["Biscuit", " Old  Mill/Bridge ", "Tom's :3 #house", "Zoë", "", "-", "X", "Level-2"];
        assert_eq!(one_line(&names.map(String::from)), "Biscuit/Old Mill Bridge/Tom's 3 house/Level 2");
    }
}
