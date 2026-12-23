use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use tauri::State;

use crate::DbState;

#[derive(Serialize, Clone)]
pub struct DictionaryEntry {
    pub id: i64,
    pub language_pair_id: i64,
    pub query: String,
    pub content: String,
    pub created_at: String,
}

fn row_to_entry(row: &rusqlite::Row<'_>) -> rusqlite::Result<DictionaryEntry> {
    Ok(DictionaryEntry {
        id: row.get(0)?,
        language_pair_id: row.get(1)?,
        query: row.get(2)?,
        content: row.get(3)?,
        created_at: row.get(4)?,
    })
}

/// The id of the entry, or nothing when the word is already saved with another content:
/// that one is only replaced when `replace` asks for it.
#[tauri::command]
pub fn save_dictionary_entry(
    state: State<'_, DbState>,
    pair_id: i64,
    query: String,
    content: String,
    replace: bool,
) -> Result<Option<i64>, String> {
    save_entry(&state.db(), pair_id, &query, &content, replace)
        .map_err(|e| format!("Failed to save dictionary entry: {}", e))
}

fn save_entry(
    db: &Connection,
    pair_id: i64,
    query: &str,
    content: &str,
    replace: bool,
) -> rusqlite::Result<Option<i64>> {
    db.query_row(
        "INSERT INTO dictionary_entries (language_pair_id, query, content)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(language_pair_id, query) DO UPDATE SET
            content = excluded.content,
            created_at = datetime('now')
         WHERE ?4 OR content = excluded.content
         RETURNING id",
        rusqlite::params![pair_id, query, content, replace],
        |row| row.get(0),
    )
    .optional()
}

#[tauri::command]
pub fn get_dictionary_entries(
    state: State<'_, DbState>,
    pair_id: i64,
) -> Result<Vec<DictionaryEntry>, String> {
    let db = state.db();
    let mut stmt = db
        .prepare(
            "SELECT id, language_pair_id, query, content, created_at
             FROM dictionary_entries
             WHERE language_pair_id = ?1
             ORDER BY created_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let entries = stmt
        .query_map([pair_id], row_to_entry)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(entries)
}

#[tauri::command]
pub fn delete_dictionary_entry(
    state: State<'_, DbState>,
    entry_id: i64,
    pair_id: i64,
) -> Result<(), String> {
    let db = state.db();
    db.execute(
        "DELETE FROM dictionary_entries WHERE id = ?1 AND language_pair_id = ?2",
        rusqlite::params![entry_id, pair_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::save_entry;

    #[test]
    fn a_saved_word_is_replaced_only_when_asked() {
        let db = crate::db::in_memory();
        db.execute_batch(
            "INSERT INTO language_pairs (id, source_lang, target_lang, source_name, target_name, source_flag, target_flag)
             VALUES (1, 'en', 'de', 'English', 'German', '', '');",
        )
        .unwrap();
        let content = || -> String {
            db.query_row("SELECT content FROM dictionary_entries", [], |row| row.get(0)).unwrap()
        };
        let id = save_entry(&db, 1, "Haus", "first", false).unwrap();
        assert!(id.is_some());
        assert_eq!(save_entry(&db, 1, "Haus", "first", false).unwrap(), id);
        assert_eq!(save_entry(&db, 1, "Haus", "second", false).unwrap(), None);
        assert_eq!(content(), "first");
        assert_eq!(save_entry(&db, 1, "Haus", "second", true).unwrap(), id);
        assert_eq!(content(), "second");
    }
}
