//! Connects Claude Code to Dogear (mcp.rs), and says whether it is. Claude Code's own command does
//! it: its settings are its own, so Dogear only reads them.

use std::env;
use std::ffi::OsStr;
use std::fs;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::State;

use crate::error::{Error, Result};
use crate::mcp::Asked;
use crate::state::Dogear;

/// What Dogear is called in an AI's settings.
const NAME: &str = "dogear";
const CLAUDE_CODE: &str = "claude-code";
const LONGEST: Duration = Duration::from_secs(40);

/// Don't flash a console window.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Claude {
    /// It isn't on this computer, as far as Dogear can tell.
    Missing,
    Off,
    On,
    /// Connected to another copy of Dogear than this one.
    Other,
}

/// What the settings show.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    claude: Claude,
    /// The program of that other copy.
    other: String,
    /// When Claude Code last used Dogear, or empty.
    claude_used: String,
    /// The last time another AI did.
    another: Option<Asked>,
    /// What other AI tools take in their settings.
    settings: String,
    /// What to paste to Claude, so that it connects itself.
    message: String,
}

#[tauri::command(async)]
pub fn connection(dogear: State<'_, Dogear>) -> Result<Connection> {
    let this = env::current_exe()?;
    let program = in_config(&config());
    let claude = match &program {
        Some(program) if same(program, &this) => Claude::On,
        Some(_) => Claude::Other,
        None if find_claude().is_some() => Claude::Off,
        None => Claude::Missing,
    };
    let (by_claude, by_others): (Vec<_>, Vec<_>) =
        Asked::all(dogear.store.root()).into_iter().partition(|asked| asked.by == CLAUDE_CODE);
    let home = env::var("DOGEAR_HOME").ok();
    Ok(Connection {
        claude,
        other: program.filter(|_| claude == Claude::Other).unwrap_or_default(),
        claude_used: by_claude.into_iter().next().map(|asked| asked.at).unwrap_or_default(),
        another: by_others.into_iter().next(),
        settings: pretty(&json!({ "mcpServers": { NAME: server(&this, home.as_deref()) } })),
        message: message(&this, home.as_deref()),
    })
}

#[tauri::command(async)]
pub fn connect_claude() -> Result<()> {
    let claude = find_claude().ok_or_else(not_found)?;
    let this = env::current_exe()?;
    if in_config(&config()).is_some() {
        run(&claude, &["mcp", "remove", "--scope", "user", NAME])?;
    }
    let args = add(&this, env::var("DOGEAR_HOME").ok().as_deref());
    run(&claude, &args.iter().map(String::as_str).collect::<Vec<_>>())?;
    match in_config(&config()) {
        Some(program) if same(&program, &this) => Ok(()),
        _ => Err(Error::said("Claude Code said it was connected, but it isn't in its settings.")),
    }
}

#[tauri::command(async)]
pub fn disconnect_claude() -> Result<()> {
    run(&find_claude().ok_or_else(not_found)?, &["mcp", "remove", "--scope", "user", NAME])
}

fn not_found() -> Error {
    Error::said("Claude Code wasn't found on this PC. Ask Claude to do it: Dogear is the MCP server called \"dogear\".")
}

/// How an AI starts Dogear's server. If this Dogear keeps its notes somewhere else, so does that one.
fn server(this: &Path, home: Option<&str>) -> Value {
    let mut server = json!({ "command": this, "args": ["mcp"] });
    if let Some(home) = home {
        server["env"] = json!({ "DOGEAR_HOME": home });
    }
    server
}

fn add(this: &Path, home: Option<&str>) -> Vec<String> {
    let mut args = vec!["mcp".to_string(), "add".into(), "--scope".into(), "user".into()];
    // Another option has to come after it, or the name is taken for one more variable.
    args.extend(home.into_iter().flat_map(|home| ["--env".to_string(), format!("DOGEAR_HOME={home}")]));
    args.extend(["--transport", "stdio", NAME, "--"].map(String::from));
    args.extend([this.display().to_string(), "mcp".into()]);
    args
}

fn message(this: &Path, home: Option<&str>) -> String {
    let quoted = |word: String| if word.contains([' ', '\\']) { format!("\"{word}\"") } else { word };
    let command = add(this, home).into_iter().map(quoted).collect::<Vec<_>>().join(" ");
    let entry = pretty(&json!({ NAME: server(this, home) }));
    format!(
        "Please connect yourself to Dogear, the app that keeps my notes about what's wrong in other apps. It's an MCP \
         server on this computer. Add it for all my projects with this command:\n\nclaude {command}\n\nIf there's no \
         `claude` command here, add this under `mcpServers` in `.claude.json` in my user folder instead, and leave the \
         rest of that file as it is:\n\n{entry}\n\nThen tell me to start a new session."
    )
}

fn pretty(value: &Value) -> String {
    serde_json::to_string_pretty(value).unwrap_or_default()
}

/// Where Claude Code keeps what's for all projects.
fn config() -> PathBuf {
    env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from).or_else(env::home_dir).unwrap_or_default().join(".claude.json")
}

/// The program Claude Code starts for Dogear, if it's connected.
fn in_config(config: &Path) -> Option<String> {
    let text = fs::read_to_string(config).ok()?;
    let config: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    Some(config["mcpServers"][NAME]["command"].as_str()?.to_string())
}

fn same(program: &str, this: &Path) -> bool {
    let plain = |path: &str| path.replace('/', "\\").to_lowercase();
    plain(program) == plain(&this.to_string_lossy())
}

fn find_claude() -> Option<PathBuf> {
    let home = env::home_dir();
    let data = env::var_os("APPDATA").map(PathBuf::from);
    claude_in(&env::var_os("PATH").unwrap_or_default(), home.as_deref(), data.as_deref())
}

/// On the PATH, or where its installers put it: a PATH from before it was installed doesn't have it.
fn claude_in(path: &OsStr, home: Option<&Path>, data: Option<&Path>) -> Option<PathBuf> {
    env::split_paths(path)
        .chain(home.map(|home| home.join(".local").join("bin")))
        .chain(data.map(|data| data.join("npm")))
        .filter(|folder| folder.is_absolute())
        .flat_map(|folder| ["claude.exe", "claude.cmd"].map(|name| folder.join(name)))
        .find(|program| program.is_file())
}

fn run(claude: &Path, args: &[&str]) -> Result<()> {
    let failed = |why: &str| Error::said(format!("Claude Code couldn't do it: {why}"));
    let mut running = Command::new(claude)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|problem| failed(&problem.to_string()))?;
    let said = running.stderr.take().map(|mut from| {
        thread::spawn(move || {
            let mut said = Vec::new();
            let _ = from.read_to_end(&mut said);
            String::from_utf8_lossy(&said).trim().to_string()
        })
    });
    let begun = Instant::now();
    let ended = loop {
        if let Some(ended) = running.try_wait()? {
            break ended;
        }
        if begun.elapsed() > LONGEST {
            let _ = running.kill();
            return Err(failed("it didn't answer. Try again."));
        }
        thread::sleep(Duration::from_millis(50));
    };
    if ended.success() {
        return Ok(());
    }
    let said = said.and_then(|said| said.join().ok()).unwrap_or_default();
    Err(failed(said.lines().last().filter(|line| !line.is_empty()).unwrap_or("it didn't say why.")))
}

#[cfg(test)]
mod tests {
    use super::*;

    const THIS: &str = r"C:\Program Files\Dogear\dogear.exe";

    #[test]
    fn its_connected_only_if_claude_code_starts_this_copy() {
        let folder = tempfile::tempdir().unwrap();
        let config = folder.path().join(".claude.json");
        assert_eq!(in_config(&config), None);
        fs::write(&config, r#"{ "mcpServers": { "other": { "command": "x" } } }"#).unwrap();
        assert_eq!(in_config(&config), None);
        fs::write(&config, json!({ "mcpServers": { NAME: server(Path::new(THIS), None) } }).to_string()).unwrap();
        let program = in_config(&config).unwrap();
        assert!(same(&program, Path::new("c:/program files/dogear/DOGEAR.exe")));
        assert!(!same(&program, Path::new(r"D:\builds\dogear.exe")));
        fs::write(&config, "{ half").unwrap();
        assert_eq!(in_config(&config), None);
    }

    #[test]
    fn claude_code_is_found_where_its_installers_put_it() {
        let folder = tempfile::tempdir().unwrap();
        let (home, data) = (folder.path().join("home"), folder.path().join("data"));
        let find = || claude_in(OsStr::new("relative"), Some(&home), Some(&data));
        assert_eq!(find(), None);
        for place in [data.join("npm").join("claude.cmd"), home.join(".local").join("bin").join("claude.exe")] {
            fs::create_dir_all(place.parent().unwrap()).unwrap();
            fs::write(&place, "").unwrap();
            assert_eq!(find(), Some(place));
        }
    }

    #[test]
    fn what_you_copy_has_everything_an_ai_needs() {
        let words = message(Path::new(THIS), Some(r"D:\My notes"));
        let command = r#"claude mcp add --scope user --env "DOGEAR_HOME=D:\My notes" --transport stdio dogear -- "C:\Program Files\Dogear\dogear.exe" mcp"#;
        assert!(words.contains(command), "{words}");
        assert!(!message(Path::new(THIS), None).contains("DOGEAR_HOME"));
        assert_eq!(server(Path::new(THIS), None), json!({ "command": THIS, "args": ["mcp"] }));
    }
}
