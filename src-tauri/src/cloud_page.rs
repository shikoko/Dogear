//! What the settings show about the cloud copy, and ask of it.

use chrono::{DateTime, Local};
use dogear_copy::cloudflare::page_for_a_key;
use dogear_copy::server::LastAsked;
use dogear_copy::version::can_set_up;
use dogear_copy::what::amounts;
use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::cloud::Wanted;
use crate::cloud_key;
use crate::error::{Error, Result};
use crate::state::Dogear;

const CONNECTORS: &str = "https://claude.ai/customize/connectors";

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
enum Stage {
    Off,
    SettingUp,
    On,
    Deleting,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Project {
    project: String,
    on: bool,
    /// Its open notes, and how much they are.
    notes: usize,
    size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudCopy {
    stage: Stage,
    /// False for a Dogear that was built without the server.
    supported: bool,
    step: String,
    projects: Vec<Project>,
    used: u64,
    most: u64,
    /// Notes that don't fit, and ones that are still being sent.
    waiting: usize,
    left: usize,
    copied: Option<DateTime<Local>>,
    asked: Option<LastAsked>,
    offline: bool,
    problem: String,
}

#[tauri::command(async)]
pub fn cloud_copy(dogear: State<'_, Dogear>) -> CloudCopy {
    let mut found = amounts(&dogear.store);
    let projects = dogear.settings().projects(dogear.store.root());
    let known = dogear.cloud.known();
    let is_on = known.kept.made.is_some();
    let of = |project: String| {
        let amount = found.remove(&project).unwrap_or_default();
        Project { on: known.kept.projects.contains(&project), project, notes: amount.notes, size: amount.size }
    };
    CloudCopy {
        stage: match (is_on, known.step.is_empty()) {
            (false, true) => Stage::Off,
            (false, false) => Stage::SettingUp,
            (true, true) => Stage::On,
            (true, false) => Stage::Deleting,
        },
        supported: can_set_up(),
        step: known.step.clone(),
        projects: projects.into_iter().map(of).collect(),
        used: known.kept.standing.used,
        most: known.kept.standing.most,
        waiting: known.kept.standing.waiting,
        left: known.left,
        copied: known.kept.copied,
        asked: known.kept.standing.asked.clone(),
        offline: known.offline,
        problem: known.problem.clone(),
    }
}

fn open(app: &AppHandle, page: &str) -> Result<()> {
    app.opener()
        .open_url(page, None::<&str>)
        .map_err(|problem| Error::said(format!("The page couldn't be opened: {problem}")))
}

/// Cloudflare's page to make a key, with everything filled in.
#[tauri::command(async)]
pub fn open_cloudflare(app: AppHandle) -> Result<()> {
    open(&app, &page_for_a_key())
}

/// Claude's page to add a connector.
#[tauri::command(async)]
pub fn open_connectors(app: AppHandle) -> Result<()> {
    open(&app, CONNECTORS)
}

#[tauri::command(async)]
pub fn set_up_cloud_copy(app: AppHandle, dogear: State<'_, Dogear>, key: String) -> Result<()> {
    if key.trim().is_empty() {
        return Err(Error::said("Paste the key first."));
    }
    dogear.cloud.ask(&app, |known| {
        known.problem.clear();
        known.step = "Starting".into();
        known.wanted = Some(Wanted::SetUp { key });
    });
    Ok(())
}

#[tauri::command(async)]
pub fn turn_off_cloud_copy(app: AppHandle, dogear: State<'_, Dogear>) -> Result<()> {
    let mut saved = Ok(());
    dogear.cloud.ask(&app, |known| {
        known.problem.clear();
        known.step = "Deleting the copy".into();
        // Whatever happens, nothing more goes there.
        known.kept.projects.clear();
        saved = known.kept.save(dogear.store.root());
        known.wanted = Some(Wanted::TurnOff);
    });
    saved.map_err(|problem| Error::said(problem.to_string()))
}

/// Turns a project on, or off, which deletes it there.
#[tauri::command(async)]
pub fn copy_project(app: AppHandle, dogear: State<'_, Dogear>, project: String, on: bool) -> Result<()> {
    let mut saved = Ok(());
    dogear.cloud.ask(&app, |known| {
        known.kept.turn(&project, on);
        saved = known.kept.save(dogear.store.root());
    });
    saved.map_err(|problem| Error::said(problem.to_string()))
}

/// What to paste into Claude.
#[tauri::command(async)]
pub fn cloud_copy_address(dogear: State<'_, Dogear>) -> Result<String> {
    let known = dogear.cloud.known();
    known
        .kept
        .made
        .as_ref()
        .map(|made| format!("{}/mcp", made.address))
        .ok_or_else(|| Error::said("The cloud copy is off."))
}

/// What the page asks for that lets an AI in.
#[tauri::command(async)]
pub fn cloud_copy_code(dogear: State<'_, Dogear>) -> Result<String> {
    let made = dogear.cloud.known().kept.made.clone().ok_or_else(|| Error::said("The cloud copy is off."))?;
    Ok(cloud_key::get(&made)?.code)
}
