//! Puts the app together and runs it.

use tauri::Manager;

use crate::state::Dogear;
use crate::{
    cloud, cloud_page, commands, connect, follow, icon, in_app, note_box, notes, place, plan_page, run_page, settings,
    shortcut, speech_page, step_box, there, told, tray, updates, windows,
};

pub fn run() {
    let app = tauri::Builder::default()
        // First, so a second copy does nothing but bring up the one that's running.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| windows::show_notebook(app)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Dogear::open(settings::home()))
        .on_window_event(windows::on_event)
        .invoke_handler(tauri::generate_handler![
            commands::overview,
            commands::open_apps,
            commands::app_picture,
            commands::add_app,
            commands::name_project,
            commands::remove_app,
            commands::set_seconds,
            commands::set_paused,
            commands::set_shortcut,
            commands::set_video_shortcut,
            commands::set_plan_shortcut,
            connect::connection,
            connect::connect_claude,
            connect::disconnect_claude,
            cloud_page::cloud_copy,
            cloud_page::open_cloudflare,
            cloud_page::set_up_cloud_copy,
            cloud_page::turn_off_cloud_copy,
            cloud_page::copy_project,
            cloud_page::cloud_copy_address,
            cloud_page::cloud_copy_code,
            cloud_page::open_connectors,
            notes::notes,
            notes::fixed_notes,
            notes::given_to_claude,
            notes::close_note,
            notes::send_back,
            notes::edit_note,
            notes::add_to_note,
            notes::edit_added,
            notes::label_note,
            notes::rename_part,
            notes::check_again,
            notes::delete_note,
            notes::open_note_folder,
            there::take_me_there,
            there::take_me_to,
            in_app::run_in_app,
            note_box::note_box,
            note_box::add_and_note,
            note_box::switch_note,
            note_box::draw_on_note,
            note_box::fit_note,
            note_box::save_note,
            note_box::discard_note,
            step_box::write_on_step,
            step_box::back_to_step,
            step_box::back_to_app,
            plan_page::plans,
            plan_page::add_plan,
            plan_page::answer_step,
            plan_page::wrong_at_step,
            plan_page::go_to_step,
            plan_page::end_plan,
            plan_page::plan_results,
            plan_page::told_results,
            plan_page::delete_plan,
            plan_page::plan_guide,
            run_page::runs,
            run_page::run_command,
            run_page::stop_command,
            run_page::printed,
            run_page::open_printed,
            run_page::run_in_words,
            run_page::use_folder,
            run_page::choose_folder,
            run_page::told_run,
            speech_page::speaking,
            speech_page::turn_on_speaking,
            speech_page::turn_off_speaking,
            speech_page::set_spoken_names,
            speech_page::listen_to_me,
            speech_page::write_it_down,
            speech_page::forget_it,
            updates::check_for_update,
            updates::restart_to_update,
            updates::set_auto_update,
            updates::set_betas,
        ])
        .setup(|app| {
            tray::add(app.handle())?;
            icon::fit(app.handle());
            shortcut::settle(app.handle());
            show_pictures(app)?;
            app.state::<Dogear>().store.nothing_runs();
            // Apps only say where you are if this is there. Dogear works without it.
            if let Some(live) = told::live_folder() {
                let _ = std::fs::create_dir_all(live);
            }
            follow::start(app.handle().clone());
            notes::watch(app.handle().clone());
            updates::start(app.handle().clone());
            cloud::start(app.handle().clone());
            place::open(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|_, _| {}),
        // There's no window to say it in.
        Err(problem) => eprintln!("Dogear couldn't start: {problem}"),
    }
}

/// Lets the notebook show the pictures and clips in the notes' folder, and nothing outside it.
/// The folder has to be there first, or Windows' two ways of writing its path don't match.
fn show_pictures(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let root = app.state::<Dogear>().store.root().to_path_buf();
    std::fs::create_dir_all(&root)?;
    app.asset_protocol_scope().allow_directory(&root, true)?;
    Ok(())
}
