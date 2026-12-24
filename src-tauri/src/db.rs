use rusqlite::Connection;
use std::path::{Path, PathBuf};

pub fn init_database(base_dir: &Path) -> Result<Connection, String> {
    let db_path = base_dir.join("omnilingo.db");
    let conn = Connection::open(&db_path).map_err(|e| format!("Failed to open database: {}", e))?;

    // Enable WAL mode for better performance
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;")
        .map_err(|e| format!("Failed to set pragmas: {}", e))?;

    register_custom_functions(&conn)?;
    let version = get_schema_version(&conn)?;
    if removes_data(version) {
        keep_copy(&conn, base_dir, version).map_err(|e| {
            format!(
                "Omnilingo keeps a copy of your data before an update that removes some of it, and could not write \
                 it in {}: {}. Nothing was changed. Free some disk space, then try again.",
                base_dir.display(),
                e
            )
        })?;
    }
    run_migrations(&conn)?;
    Ok(conn)
}

/// "omnilingo-before-update-2026-01-31-v7.db", next to the database.
const COPY_PREFIX: &str = "omnilingo-before-update";

/// The migrations left to apply drop something a user of that version may have filled.
fn removes_data(version: i64) -> bool {
    version > 0
        && MIGRATIONS
            .iter()
            .any(|(v, sql)| *v > version && (sql.contains("DROP TABLE") || sql.contains("DROP COLUMN")))
}

/// The whole database in a file of its own, without the AI key that old versions kept in clear.
/// It has its final name only once it is complete and could be read back.
fn keep_copy(conn: &Connection, dir: &Path, version: i64) -> Result<(), String> {
    let unfinished = dir.join(format!("{COPY_PREFIX}.tmp"));
    if unfinished.exists() {
        std::fs::remove_file(&unfinished).map_err(|e| e.to_string())?;
    }
    conn.execute("VACUUM INTO ?1", [unfinished.to_string_lossy()]).map_err(|e| e.to_string())?;
    // Another window of the app did the update since `version` was read, and kept its own copy:
    // this one no longer has what was removed, and must not take its place.
    if get_schema_version(&Connection::open(&unfinished).map_err(|e| e.to_string())?)? != version {
        return std::fs::remove_file(&unfinished).map_err(|e| e.to_string());
    }
    let write = || -> rusqlite::Result<String> {
        let copy = Connection::open(&unfinished)?;
        copy.execute_batch("PRAGMA journal_mode=MEMORY; PRAGMA secure_delete=ON;")?;
        if has_column(&copy, "settings", "ai_api_key")? {
            copy.execute("UPDATE settings SET ai_api_key = ''", [])?;
        }
        copy.query_row("PRAGMA quick_check", [], |row| row.get(0))
    };
    let state = write().map_err(|e| e.to_string())?;
    if state != "ok" {
        return Err(state);
    }
    let day = chrono::Local::now().format("%Y-%m-%d");
    let sync = || -> std::io::Result<()> {
        std::fs::OpenOptions::new().write(true).open(&unfinished)?.sync_all()?;
        // One copy a day is enough: until the migration is done, the database still has everything.
        std::fs::rename(&unfinished, dir.join(format!("{COPY_PREFIX}-{day}-v{version}.db")))
    };
    sync().map_err(|e| e.to_string())
}

/// The copies kept before the updates that removed data.
pub fn copies(dir: &Path) -> Vec<PathBuf> {
    let named = |path: &PathBuf| {
        path.file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.starts_with(COPY_PREFIX) && name.ends_with(".db"))
    };
    let mut found: Vec<PathBuf> = std::fs::read_dir(dir)
        .map(|files| files.flatten().map(|file| file.path()).filter(named).collect())
        .unwrap_or_default();
    found.sort();
    found
}

fn register_custom_functions(conn: &Connection) -> Result<(), String> {
    conn.create_scalar_function(
        "unaccent",
        1,
        rusqlite::functions::FunctionFlags::SQLITE_UTF8
            | rusqlite::functions::FunctionFlags::SQLITE_DETERMINISTIC,
        |ctx| {
            let s: String = ctx.get(0)?;
            Ok(normalize_for_search(&s))
        },
    )
    .map_err(|e| format!("Failed to register unaccent function: {}", e))?;
    Ok(())
}

/// Normalize a string for accent-insensitive, case-insensitive search.
/// Strips diacritics, lowercases, expands ß→ss, æ→ae, œ→oe.
pub fn normalize_for_search(s: &str) -> String {
    let mut result = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'À' | 'Á' | 'Â' | 'Ã' | 'Ä' | 'Å' => {
                result.push('a')
            }
            'è' | 'é' | 'ê' | 'ë' | 'È' | 'É' | 'Ê' | 'Ë' => result.push('e'),
            'ì' | 'í' | 'î' | 'ï' | 'Ì' | 'Í' | 'Î' | 'Ï' => result.push('i'),
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'Ò' | 'Ó' | 'Ô' | 'Õ' | 'Ö' => result.push('o'),
            'ù' | 'ú' | 'û' | 'ü' | 'Ù' | 'Ú' | 'Û' | 'Ü' => result.push('u'),
            'ñ' | 'Ñ' => result.push('n'),
            'ç' | 'Ç' => result.push('c'),
            'ß' => result.push_str("ss"),
            'ÿ' | 'Ÿ' => result.push('y'),
            'æ' | 'Æ' => result.push_str("ae"),
            'œ' | 'Œ' => result.push_str("oe"),
            _ => {
                for lc in c.to_lowercase() {
                    result.push(lc);
                }
            }
        }
    }
    result
}

/// In order. Each one is applied with its version number in a single transaction.
const MIGRATIONS: [(i64, &str); 12] = [
    (1, include_str!("../migrations/001_initial_schema.sql")),
    (2, include_str!("../migrations/002_ai_providers.sql")),
    (3, include_str!("../migrations/003_favorites_and_stats.sql")),
    (4, include_str!("../migrations/004_chat_history.sql")),
    (5, include_str!("../migrations/005_simplification.sql")),
    (6, include_str!("../migrations/006_custom_ai_url.sql")),
    (7, include_str!("../migrations/007_favorite_lists.sql")),
    (8, include_str!("../migrations/008_drop_srs.sql")),
    (9, include_str!("../migrations/009_remove_freedict.sql")),
    (10, include_str!("../migrations/010_dictionary_entries.sql")),
    (11, include_str!("../migrations/011_sealed_ai_key.sql")),
    (12, include_str!("../migrations/012_codex_model.sql")),
];

fn run_migrations(conn: &Connection) -> Result<(), String> {
    let current_version = get_schema_version(conn)?;
    for (version, sql) in MIGRATIONS {
        if version > current_version {
            apply_migration(conn, version, sql)
                .map_err(|e| format!("Migration {:03} failed: {}", version, e))?;
        }
    }
    Ok(())
}

/// All or nothing: the app may be closed, or the machine switched off, at any point.
fn apply_migration(conn: &Connection, version: i64, sql: &str) -> rusqlite::Result<()> {
    let tx = conn.unchecked_transaction()?;
    tx.execute_batch(&without_existing_columns(&tx, sql)?)?;
    tx.execute(
        "INSERT OR REPLACE INTO schema_version (version) VALUES (?1)",
        [version],
    )?;
    tx.commit()
}

/// Up to 2.17.7 the statements of a migration were committed one by one, so an
/// interrupted one left some of its columns behind and the database could never be
/// opened again. `ADD COLUMN` has no `IF NOT EXISTS`: leave out the columns already there.
/// Every `ALTER TABLE` of the migrations is on a line of its own.
fn without_existing_columns(conn: &Connection, sql: &str) -> rusqlite::Result<String> {
    let mut kept = String::with_capacity(sql.len());
    for line in sql.lines() {
        let words: Vec<&str> = line.split_whitespace().collect();
        if let ["ALTER", "TABLE", table, "ADD", "COLUMN", column, ..] = words[..] {
            if has_column(conn, table, column)? {
                continue;
            }
        }
        kept.push_str(line);
        kept.push('\n');
    }
    Ok(kept)
}

fn has_column(conn: &Connection, table: &str, column: &str) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM pragma_table_info(?1) WHERE name = ?2)",
        [table, column],
        |row| row.get(0),
    )
}

/// 0 for a new database. A failed read is an error, not a new database.
fn get_schema_version(conn: &Connection) -> Result<i64, String> {
    let read = || -> rusqlite::Result<i64> {
        let known: bool = conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_version')",
            [],
            |row| row.get(0),
        )?;
        if !known {
            return Ok(0);
        }
        conn.query_row("SELECT COALESCE(MAX(version), 0) FROM schema_version", [], |row| row.get(0))
    };
    read().map_err(|e| format!("Failed to read the database version: {}", e))
}

/// The current schema with the same foreign key rules as the real database.
#[cfg(test)]
pub fn in_memory() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
    register_custom_functions(&conn).unwrap();
    run_migrations(&conn).unwrap();
    conn
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Written by SQLite 3.45.0, the version bundled up to 2.17.3, with that release's schema.
    const SAVED_BY_2_17_3: &[u8] = include_bytes!("../tests/fixtures/omnilingo-2.17.3.sqlite");

    #[test]
    fn opens_a_database_saved_by_an_earlier_version() {
        let dir = std::env::temp_dir().join(format!("omnilingo-db-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("omnilingo.db"), SAVED_BY_2_17_3).unwrap();

        // Twice: the first run migrates the file, the second reads what the first left.
        for _ in 0..2 {
            let conn = init_database(&dir).unwrap();
            let text = |sql: &str| {
                conn.query_row(sql, [], |row| row.get::<_, String>(0))
                    .unwrap()
            };
            assert_eq!(text("PRAGMA integrity_check"), "ok");
            assert_eq!(get_schema_version(&conn), Ok(12));
            assert_eq!(text("SELECT ai_model FROM settings"), "example-model");
            assert_eq!(text("SELECT target_name FROM language_pairs"), "French");
            assert_eq!(text("SELECT content FROM chat_messages"), "Wie heißt du? Ça va.");
            assert_eq!(
                text("SELECT content FROM dictionary_entries WHERE unaccent(query) = 'strasse'"),
                "**die Straße** : la rue"
            );
        }

        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn opens_a_database_whose_migration_was_interrupted() {
        let dir = std::env::temp_dir().join(format!("omnilingo-half-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        {
            // Closed after the first statement of migration 002.
            let conn = Connection::open(dir.join("omnilingo.db")).unwrap();
            conn.execute_batch(include_str!("../migrations/001_initial_schema.sql"))
                .unwrap();
            conn.execute_batch(
                "ALTER TABLE settings ADD COLUMN ai_provider TEXT DEFAULT 'claude-code';
                 UPDATE settings SET ai_provider = 'mistral';",
            )
            .unwrap();
        }

        let conn = init_database(&dir).unwrap();
        let provider: String = conn
            .query_row("SELECT ai_provider FROM settings", [], |row| row.get(0))
            .unwrap();
        assert_eq!(provider, "mistral");
        assert_eq!(get_schema_version(&conn), Ok(12));

        drop(conn);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Saved by 2.13.2: a flashcard, a favorite, and the AI key in clear.
    fn saved_with_flashcards(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("omnilingo-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let conn = Connection::open(dir.join("omnilingo.db")).unwrap();
        for (version, sql) in &MIGRATIONS[..7] {
            apply_migration(&conn, *version, sql).unwrap();
        }
        conn.execute_batch(
            "INSERT INTO language_pairs (id, source_lang, target_lang, source_name, target_name, source_flag, target_flag)
             VALUES (1, 'en', 'de', 'English', 'German', '', '');
             INSERT INTO words (id, language_pair_id, source_word, target_word) VALUES (5, 1, 'my own card', 'meine Karte');
             INSERT INTO srs_cards (word_id, language_pair_id, repetitions, next_review) VALUES (5, 1, 9, '2026-01-01');
             INSERT INTO favorites (word_id, language_pair_id) VALUES (5, 1);
             UPDATE settings SET ai_api_key = 'dummy-' || 'example-key';",
        )
        .unwrap();
        dir
    }

    #[test]
    fn keeps_a_copy_before_an_update_that_removes_data() {
        let dir = saved_with_flashcards("copy");
        for _ in 0..2 {
            assert_eq!(get_schema_version(&init_database(&dir).unwrap()), Ok(12));
        }

        let kept = copies(&dir);
        assert_eq!(kept.len(), 1, "{kept:?}");
        let copy = Connection::open(&kept[0]).unwrap();
        let card: (String, i64) = copy
            .query_row(
                "SELECT w.target_word, c.repetitions FROM srs_cards c
                 JOIN words w ON w.id = c.word_id JOIN favorites f ON f.word_id = w.id",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(card, ("meine Karte".into(), 9));
        drop(copy);
        let bytes = std::fs::read(&kept[0]).unwrap();
        assert!(!bytes.windows(17).any(|part| part == b"dummy-example-key"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// The app was opened twice: the other window did the update after this one read the version.
    #[test]
    fn keeps_the_copy_when_another_window_did_the_update_first() {
        let dir = saved_with_flashcards("twice");
        let conn = init_database(&dir).unwrap();
        keep_copy(&conn, &dir, 7).unwrap();

        let kept = copies(&dir);
        assert_eq!(kept.len(), 1, "{kept:?}");
        let copy = Connection::open(&kept[0]).unwrap();
        let cards: i64 = copy.query_row("SELECT COUNT(*) FROM srs_cards", [], |row| row.get(0)).unwrap();
        assert_eq!(cards, 1);
        drop(copy);
        assert!(!dir.join("omnilingo-before-update.tmp").exists());
        drop(conn); // Windows removes no file that is open.
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn forgets_the_codex_model_nobody_chose() {
        for (provider, model, kept) in [
            ("codex", "codex-mini-latest", ""),
            ("codex", "a-model", "a-model"),
            ("custom", "codex-mini-latest", "codex-mini-latest"),
        ] {
            let conn = Connection::open_in_memory().unwrap();
            for (version, sql) in &MIGRATIONS[..11] {
                apply_migration(&conn, *version, sql).unwrap();
            }
            conn.execute("UPDATE settings SET ai_provider = ?1, ai_model = ?2", [provider, model]).unwrap();
            run_migrations(&conn).unwrap();
            let left: String = conn.query_row("SELECT ai_model FROM settings", [], |row| row.get(0)).unwrap();
            assert_eq!(left, kept, "{provider} {model}");
        }
    }

    #[test]
    fn removes_nothing_when_the_copy_cannot_be_written() {
        let dir = saved_with_flashcards("no-copy");
        // Stands where the copy has to be written, and cannot be replaced by a file.
        std::fs::create_dir_all(dir.join("omnilingo-before-update.tmp/full")).unwrap();
        assert!(init_database(&dir).is_err());

        let conn = Connection::open(dir.join("omnilingo.db")).unwrap();
        assert_eq!(get_schema_version(&conn), Ok(7));
        let cards: i64 = conn.query_row("SELECT COUNT(*) FROM srs_cards", [], |row| row.get(0)).unwrap();
        assert_eq!(cards, 1);
        drop(conn);

        std::fs::remove_dir_all(dir.join("omnilingo-before-update.tmp")).unwrap();
        assert!(init_database(&dir).is_ok());
        assert_eq!(copies(&dir).len(), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_migration_that_fails_changes_nothing() {
        let conn = in_memory();
        let sql = "CREATE TABLE notes (id INTEGER);\nINSERT INTO missing VALUES (1);";
        assert!(apply_migration(&conn, 12, sql).is_err());
        let left: i64 = conn
            .query_row("SELECT COUNT(*) FROM sqlite_master WHERE name = 'notes'", [], |row| row.get(0))
            .unwrap();
        assert_eq!(left, 0);
        assert_eq!(get_schema_version(&conn), Ok(12));
    }
}
