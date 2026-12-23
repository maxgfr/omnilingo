use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

mod commands;
mod db;
mod secrets;

pub struct DbState(pub Mutex<rusqlite::Connection>);
pub struct BaseDirState(pub PathBuf);

impl DbState {
    /// Acquire the DB lock, recovering from a poisoned mutex if a previous holder panicked.
    pub fn db(&self) -> std::sync::MutexGuard<'_, rusqlite::Connection> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// Opens the database, once. `get_settings` asks again after a failure, which the app shows
/// with a button to try again: closing without a word would look like the data is lost.
pub fn open_data(app: &tauri::AppHandle) -> Result<(), String> {
    if app.try_state::<DbState>().is_some() {
        return Ok(());
    }
    let conn = db::init_database(&app.state::<BaseDirState>().0)?;
    commands::settings::ensure_settings_exist(&conn).ok();
    app.manage(DbState(Mutex::new(conn)));
    Ok(())
}

pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_process::init());

    if !cfg!(debug_assertions) {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    // MCP Bridge for E2E testing (requires --features mcp).
    // The plugin listens on every interface unless told otherwise, and whoever
    // reaches it can run code in the app: keep it on this machine.
    #[cfg(feature = "mcp")]
    {
        builder = builder.plugin(
            tauri_plugin_mcp_bridge::Builder::new()
                .bind_address("127.0.0.1")
                .build(),
        );
    }

    builder
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            // Persistent per-user data dir.
            //
            // Release builds MUST use `app_data_dir()` (e.g. on macOS:
            // ~/Library/Application Support/com.omnilingo.app). Earlier
            // versions used `resource_dir()`, which on macOS lives inside
            // the read-only `.app` bundle and gets wiped every time the
            // user installs an update — destroying the SQLite DB and the
            // memory/ files.
            let base_dir = if cfg!(debug_assertions) {
                PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .parent()
                    .expect("Failed to get project root")
                    .to_path_buf()
            } else {
                let dir = app
                    .path()
                    .app_data_dir()
                    .expect("Failed to resolve app data dir");
                std::fs::create_dir_all(&dir)
                    .expect("Failed to create app data dir");
                dir
            };

            let _ = std::fs::create_dir_all(base_dir.join("memory/sessions"));
            let _ = std::fs::create_dir_all(base_dir.join("exercises"));

            app.manage(BaseDirState(base_dir));
            if let Err(e) = open_data(app.handle()) {
                log::error!("The database could not be opened: {}", e);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Settings
            commands::settings::get_settings,
            commands::settings::update_setting,
            commands::settings::get_language_pairs,
            commands::settings::set_active_language_pair,
            commands::settings::create_language_pair,
            commands::settings::delete_language_pair,
            // Memory
            commands::memory::read_memory_file,
            // AI
            commands::ai::ask_ai,
            commands::ai::ask_ai_conversation,
            commands::ai::get_ai_settings_cmd,
            commands::ai::set_ai_provider,
            commands::ai::test_ai_connection,
            commands::ai::set_ai_custom_url,
            commands::ai::generate_vocabulary,
            commands::ai::generate_grammar,
            // Grammar
            commands::grammar::get_grammar_topics,
            commands::grammar::save_grammar_topic,
            commands::grammar::delete_grammar_topic,
            // Conjugation
            commands::conjugation::save_verb,
            commands::conjugation::get_verbs,
            commands::conjugation::delete_verb,
            // Dictionary (saved AI lookups)
            commands::dictionary::save_dictionary_entry,
            commands::dictionary::get_dictionary_entries,
            commands::dictionary::delete_dictionary_entry,
            // Chat
            commands::chat::get_chat_history,
            commands::chat::save_chat_message,
            commands::chat::clear_chat_history,
            // Conversation
            commands::conversation::get_conversation_scenarios,
            commands::conversation::save_conversation_scenario,
            commands::conversation::update_conversation_scenario,
            commands::conversation::delete_conversation_scenario,
            commands::conversation::get_conversation_sessions,
            commands::conversation::save_conversation_session,
            commands::conversation::update_conversation_session_messages,
            commands::conversation::delete_conversation_session,
            commands::conversation::update_conversation_session_title,
            // Global
            commands::export::save_export,
            commands::export::get_update_copies,
            log_session,
            delete_all_data,
            fetch_model_catalog,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[tauri::command]
fn log_session(
    state: tauri::State<'_, DbState>,
    base_dir: tauri::State<'_, BaseDirState>,
    pair_id: i64,
    session_type: String,
    session_data: serde_json::Value,
) -> Result<(), String> {
    let db = state.db();
    db.execute(
        "INSERT INTO sessions (language_pair_id, session_type, session_data) VALUES (?1, ?2, ?3)",
        rusqlite::params![pair_id, session_type, session_data.to_string()],
    )
    .map_err(|e| e.to_string())?;

    let now = chrono::Local::now();
    let today = now.format("%Y-%m-%d").to_string();
    let mut entry = format!("\n## {} — {}\n", now.format("%H:%M"), session_type);
    if let Some(obj) = session_data.as_object() {
        for (key, val) in obj {
            entry.push_str(&format!("- {} : {}\n", key, val));
        }
    }
    let session_file = base_dir.0.join(format!("memory/sessions/{}.md", today));
    if let Err(e) = append_to_log(&session_file, &format!("# Session {}\n\n", today), &entry) {
        log::warn!("Could not write the session log: {}", e);
    }
    Ok(())
}

/// Adds to the end of the file, never rewrites what it holds.
fn append_to_log(path: &std::path::Path, header: &str, entry: &str) -> std::io::Result<()> {
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new().create(true).append(true).open(path)?;
    let text = if file.metadata()?.len() == 0 { format!("{header}{entry}") } else { entry.to_string() };
    file.write_all(text.as_bytes())
}

/// Deletes everything: the database, the settings with the AI key, the notes and the copies
/// kept before an update. Returns the files that could not be deleted or emptied.
#[tauri::command]
fn delete_all_data(
    state: tauri::State<'_, DbState>,
    base_dir: tauri::State<'_, BaseDirState>,
) -> Result<Vec<String>, String> {
    let db = state.db();

    let device_key = secrets::key_id(&db);
    commands::settings::delete_everything(&db).map_err(|e| e.to_string())?;
    secrets::forget_device_key(device_key);
    // The write-ahead log still holds the deleted rows until it is emptied.
    let _ = db.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");

    Ok(delete_files(&base_dir.0).iter().map(|path| path.display().to_string()).collect())
}

/// Empties the notes, and removes the session notes and the copies of the database. Goes on
/// after a failure, and returns what is left.
fn delete_files(base_dir: &std::path::Path) -> Vec<PathBuf> {
    let memory_dir = base_dir.join("memory");
    let mut left = Vec::new();
    for (name, title) in [
        ("progress.md", "Omnilingo Progress"),
        ("vocabulary.md", "Learned Vocabulary"),
        ("grammar-log.md", "Grammar Log"),
        ("conjugation-log.md", "Conjugation Log"),
        ("errors.md", "Frequent Errors"),
    ] {
        let path = memory_dir.join(name);
        // A note that was never written, and still cannot be, holds nothing.
        if std::fs::write(&path, format!("# {title}\n\n")).is_err() && path.exists() {
            left.push(path);
        }
    }
    let sessions_dir = memory_dir.join("sessions");
    if sessions_dir.exists() && std::fs::remove_dir_all(&sessions_dir).is_err() {
        left.push(sessions_dir.clone());
    }
    let _ = std::fs::create_dir_all(&sessions_dir);
    left.extend(db::copies(base_dir).into_iter().filter(|copy| std::fs::remove_file(copy).is_err()));
    left
}

/// Fetch model catalog from models.dev
#[tauri::command]
async fn fetch_model_catalog() -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get("https://models.dev/api.json")
        .send()
        .await
        .map_err(|e| format!("Failed to fetch model catalog: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Model catalog HTTP {}", resp.status()));
    }

    let catalog: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;

    let providers = ["anthropic", "openai", "mistral", "google"];
    let mut result = serde_json::Map::new();

    for provider in &providers {
        if let Some(p) = catalog.get(*provider) {
            if let Some(models) = p.get("models").and_then(|m| m.as_object()) {
                let model_ids: Vec<String> = models.keys().cloned().collect();
                result.insert(provider.to_string(), serde_json::json!(model_ids));
            }
        }
    }

    Ok(serde_json::Value::Object(result))
}

#[cfg(test)]
mod tests {
    use super::{append_to_log, delete_files};

    #[test]
    fn says_which_files_a_reset_leaves() {
        let dir = std::env::temp_dir().join(format!("omnilingo-reset-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let memory = dir.join("memory");
        std::fs::create_dir_all(memory.join("sessions")).unwrap();
        for file in ["memory/errors.md", "memory/sessions/2026-01-31.md", "omnilingo-before-update-2026-01-31-v7.db"] {
            std::fs::write(dir.join(file), "mine").unwrap();
        }
        // Cannot be written, on any system and by any user.
        std::fs::create_dir_all(memory.join("progress.md")).unwrap();

        assert_eq!(delete_files(&dir), [memory.join("progress.md")]);
        assert!(!std::fs::read_to_string(memory.join("errors.md")).unwrap().contains("mine"));
        assert!(!memory.join("sessions/2026-01-31.md").exists());
        assert!(!dir.join("omnilingo-before-update-2026-01-31-v7.db").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_session_log_keeps_what_it_cannot_read() {
        let path = std::env::temp_dir().join(format!("omnilingo-log-{}.md", std::process::id()));
        // Not UTF-8: saved by another editor, or cut in the middle of a letter.
        std::fs::write(&path, b"# Session\n\xc3").unwrap();
        append_to_log(&path, "# Header\n", "one\n").unwrap();
        append_to_log(&path, "# Header\n", "two\n").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"# Session\n\xc3one\ntwo\n");
        std::fs::remove_file(&path).unwrap();
    }
}
