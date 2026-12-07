//! FRAMEWRIGHT — Tauri application library crate.

pub mod application;
pub mod commands;
pub mod domain;
pub mod error;
pub mod infrastructure;

use application::app_state::AppState;
use infrastructure::app_db;
use tauri::Manager;
use tracing_subscriber::{fmt, prelude::*, EnvFilter};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::registry()
        .with(fmt::layer())
        .with(EnvFilter::from_default_env())
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            // Initialize app-level database in the Tauri app data directory
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("cannot get app data dir: {e}"))?;

            std::fs::create_dir_all(&app_data_dir)
                .map_err(|e| format!("cannot create app data dir: {e}"))?;

            let db_path = app_data_dir.join("app.sqlite");
            let db_path_str = db_path
                .to_str()
                .ok_or("app.sqlite path is not valid UTF-8")?
                .to_string();

            // Initialize the app DB synchronously by blocking on the async call
            let app_pool = tauri::async_runtime::block_on(async {
                app_db::open_app_db(&db_path_str).await
            })
            .map_err(|e| format!("failed to open app database: {e}"))?;

            let app_state = AppState::new(app_pool);
            app.manage(app_state);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::ping,
            commands::project::create_project,
            commands::project::open_project,
            commands::project::close_project,
            commands::project::list_recent_projects,
            commands::project::remove_from_recent,
            commands::document::create_document,
            commands::document::list_documents,
            commands::document::rename_document,
            commands::document::delete_document,
            commands::document::save_document,
            commands::document::load_document,
            commands::export::export_pdf,
            commands::export::count_pages,
            commands::export::preview_pages,
            commands::import_export::import_fountain_file,
            commands::import_export::import_text_file,
            commands::import_export::export_fountain_file,
            commands::import_export::export_text_file,
            commands::import_export::backup_project,
            commands::import_export::restore_backup,
            commands::import_export::export_project_archive,
            commands::import_export::list_backups,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
