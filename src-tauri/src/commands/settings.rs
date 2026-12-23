use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::DbState;

/// Ensure the settings row exists (no hardcoded language pair -- onboarding handles that)
pub fn ensure_settings_exist(conn: &Connection) -> Result<(), String> {
    conn.execute("INSERT OR IGNORE INTO settings (id) VALUES (1)", [])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize)]
pub struct Settings {
    pub active_language_pair_id: Option<i64>,
    pub dark_mode: String,
    pub ai_provider: String,
    pub ai_model: String,
}

#[derive(Serialize)]
pub struct LanguagePair {
    pub id: i64,
    pub source_lang: String,
    pub target_lang: String,
    pub source_name: String,
    pub target_name: String,
    pub source_flag: String,
    pub target_flag: String,
    pub is_active: bool,
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<Settings, String> {
    crate::open_data(&app)?;
    let state = app.state::<DbState>();
    let db = state.db();
    read_settings_from_db(&db)
}

#[tauri::command]
pub fn update_setting(state: State<'_, DbState>, key: String, value: String) -> Result<(), String> {
    let db = state.db();
    let allowed = [
        "dark_mode", "active_language_pair_id",
        "ai_provider", "ai_model",
    ];
    if !allowed.contains(&key.as_str()) {
        return Err(format!("Invalid setting key: {}", key));
    }
    let sql = format!("UPDATE settings SET {} = ?1 WHERE id = 1", key);
    db.execute(&sql, [&value])
        .map_err(|e| format!("Failed to update setting: {}", e))?;
    Ok(())
}

#[tauri::command]
pub fn get_language_pairs(state: State<'_, DbState>) -> Result<Vec<LanguagePair>, String> {
    let db = state.db();
    let mut stmt = db
        .prepare(
            "SELECT id, source_lang, target_lang, source_name, target_name,
                    source_flag, target_flag, is_active
             FROM language_pairs ORDER BY id",
        )
        .map_err(|e| e.to_string())?;

    let pairs = stmt
        .query_map([], |row| {
            Ok(LanguagePair {
                id: row.get(0)?,
                source_lang: row.get(1)?,
                target_lang: row.get(2)?,
                source_name: row.get(3)?,
                target_name: row.get(4)?,
                source_flag: row.get(5)?,
                target_flag: row.get(6)?,
                is_active: row.get::<_, i64>(7)? != 0,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(pairs)
}

#[tauri::command]
pub fn set_active_language_pair(state: State<'_, DbState>, pair_id: i64) -> Result<(), String> {
    activate_pair(&state.db(), pair_id).map_err(|e| e.to_string())
}

fn activate_pair(db: &Connection, pair_id: i64) -> rusqlite::Result<()> {
    let tx = db.unchecked_transaction()?;
    tx.execute("UPDATE language_pairs SET is_active = (id = ?1)", [pair_id])?;
    tx.execute(
        "UPDATE settings SET active_language_pair_id = ?1 WHERE id = 1",
        [pair_id],
    )?;
    tx.commit()
}

#[tauri::command]
pub fn create_language_pair(
    state: State<'_, DbState>,
    source_lang: String,
    source_name: String,
    source_flag: String,
    target_lang: String,
    target_name: String,
    target_flag: String,
) -> Result<i64, String> {
    let db = state.db();
    db.execute(
        "INSERT OR IGNORE INTO language_pairs
            (source_lang, target_lang, source_name, target_name, source_flag, target_flag)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![source_lang, target_lang, source_name, target_name, source_flag, target_flag],
    )
    .map_err(|e| format!("Failed to insert language pair: {}", e))?;

    // Re-SELECT to get the id whether we just inserted or the row already existed.
    db.query_row(
        "SELECT id FROM language_pairs WHERE source_lang = ?1 AND target_lang = ?2",
        rusqlite::params![source_lang, target_lang],
        |row| row.get(0),
    )
    .map_err(|e| format!("Failed to read created language pair: {}", e))
}

#[tauri::command]
pub fn delete_language_pair(state: State<'_, DbState>, pair_id: i64) -> Result<(), String> {
    delete_pair(&state.db(), pair_id).map_err(|e| e.to_string())
}

/// The pair and everything saved for it, or nothing when one step fails.
fn delete_pair(db: &Connection, pair_id: i64) -> rusqlite::Result<()> {
    let tx = db.unchecked_transaction()?;
    // Clear active pair reference in settings first
    tx.execute(
        "UPDATE settings SET active_language_pair_id = NULL WHERE active_language_pair_id = ?1",
        [pair_id],
    )?;
    // Delete all related data (manual cascade — all tables referencing language_pairs)
    for sql in &[
        "DELETE FROM dictionary_entries WHERE language_pair_id = ?1",
        "DELETE FROM grammar_progress WHERE topic_id IN (SELECT id FROM grammar_topics WHERE language_pair_id = ?1)",
        "DELETE FROM grammar_srs WHERE language_pair_id = ?1",
        "DELETE FROM grammar_topics WHERE language_pair_id = ?1",
        "DELETE FROM verbs WHERE language_pair_id = ?1",
        "DELETE FROM sessions WHERE language_pair_id = ?1",
        "DELETE FROM errors WHERE language_pair_id = ?1",
        "DELETE FROM chat_messages WHERE language_pair_id = ?1",
        "DELETE FROM conversation_sessions WHERE language_pair_id = ?1",
        "DELETE FROM conversation_scenarios WHERE language_pair_id = ?1",
        "DELETE FROM daily_stats WHERE language_pair_id = ?1",
        "DELETE FROM language_pairs WHERE id = ?1",
    ] {
        tx.execute(sql, [pair_id])?;
    }
    tx.commit()
}

/// Everything, with the settings and the AI key as on the first day, or nothing when one step fails.
pub fn delete_everything(db: &Connection) -> rusqlite::Result<()> {
    let tx = db.unchecked_transaction()?;
    // FK-safe order: children before parents. Scenarios belong to a pair, so the
    // built-in ones go with their pair.
    tx.execute_batch(
        "DELETE FROM dictionary_entries;
         DELETE FROM grammar_progress;
         DELETE FROM grammar_srs;
         DELETE FROM grammar_topics;
         DELETE FROM chat_messages;
         DELETE FROM conversation_sessions;
         DELETE FROM conversation_scenarios;
         DELETE FROM daily_stats;
         DELETE FROM errors;
         DELETE FROM sessions;
         DELETE FROM verbs;
         DELETE FROM settings;
         INSERT INTO settings (id) VALUES (1);
         DELETE FROM language_pairs;",
    )?;
    tx.commit()
}

pub fn read_settings_from_db(db: &rusqlite::Connection) -> Result<Settings, String> {
    db.query_row(
        "SELECT active_language_pair_id, dark_mode,
                COALESCE(ai_provider, 'anthropic'), COALESCE(ai_model, '')
         FROM settings WHERE id = 1",
        [],
        |row| {
            Ok(Settings {
                active_language_pair_id: row.get(0)?,
                dark_mode: {
                    let raw: rusqlite::types::Value = row.get(1)?;
                    match raw {
                        rusqlite::types::Value::Text(s) => s,
                        rusqlite::types::Value::Integer(i) => if i != 0 { "dark".to_string() } else { "light".to_string() },
                        _ => "system".to_string(),
                    }
                },
                ai_provider: row.get(2)?,
                ai_model: row.get(3)?,
            })
        },
    )
    .map_err(|e| format!("Failed to get settings: {}", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn count(db: &Connection, table: &str) -> i64 {
        db.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| row.get(0))
            .unwrap()
    }

    /// Two pairs, each with a verb and a scenario; the first scenario is a built-in one.
    fn fixture() -> Connection {
        let db = crate::db::in_memory();
        ensure_settings_exist(&db).unwrap();
        db.execute_batch(
            "INSERT INTO language_pairs (id, source_lang, target_lang, source_name, target_name, source_flag, target_flag)
             VALUES (1, 'en', 'de', 'English', 'German', '', ''), (2, 'en', 'fr', 'English', 'French', '', '');
             INSERT INTO verbs (language_pair_id, infinitive, translation, conjugations)
             VALUES (1, 'sein', 'to be', '{}'), (2, 'avoir', 'to have', '{}');
             INSERT INTO daily_stats (date, language_pair_id) VALUES ('2026-01-01', 1);
             INSERT INTO conversation_scenarios (language_pair_id, name, is_builtin) VALUES (1, 'Hotel', 1), (2, 'Mine', 0);",
        )
        .unwrap();
        db
    }

    #[test]
    fn deletes_a_pair_with_all_that_belongs_to_it_and_nothing_else() {
        let db = fixture();
        activate_pair(&db, 1).unwrap();
        delete_pair(&db, 1).unwrap();
        assert_eq!(count(&db, "language_pairs"), 1);
        assert_eq!(count(&db, "verbs"), 1);
        assert_eq!(read_settings_from_db(&db).unwrap().active_language_pair_id, None);
    }

    #[test]
    fn a_deletion_that_fails_removes_nothing() {
        let db = fixture();
        db.execute_batch(
            "CREATE TRIGGER refuse BEFORE DELETE ON language_pairs BEGIN SELECT RAISE(ABORT, 'refused'); END;",
        )
        .unwrap();
        assert!(delete_pair(&db, 1).is_err());
        assert!(delete_everything(&db).is_err());
        assert_eq!(count(&db, "verbs"), 2);
        assert_eq!(count(&db, "conversation_scenarios"), 2);
    }

    #[test]
    fn deletes_the_settings_and_the_ai_key_too() {
        let db = fixture();
        activate_pair(&db, 1).unwrap();
        db.execute_batch(
            "UPDATE settings SET ai_provider = 'openai', ai_model = 'a-model', dark_mode = 'dark',
                 ai_custom_url = 'https://ai.example', ai_api_key_pqbox = x'01', ai_secret_id = 'an-id';",
        )
        .unwrap();
        delete_everything(&db).unwrap();
        let settings = read_settings_from_db(&db).unwrap();
        assert_eq!((settings.ai_provider.as_str(), settings.ai_model.as_str()), ("claude-code", ""));
        let left: bool = db
            .query_row(
                "SELECT ai_api_key_pqbox IS NOT NULL OR ai_secret_id <> '' OR ai_custom_url <> '' FROM settings",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(!left);
    }

    #[test]
    fn deletes_everything_even_with_a_built_in_scenario() {
        let db = fixture();
        delete_everything(&db).unwrap();
        for table in ["language_pairs", "verbs", "conversation_scenarios", "daily_stats"] {
            assert_eq!(count(&db, table), 0, "{table}");
        }
    }
}
