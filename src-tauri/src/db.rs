use rusqlite::Connection;
use std::path::Path;

pub fn init_database(base_dir: &Path) -> Result<Connection, String> {
    let db_path = base_dir.join("omnilingo.db");
    let conn = Connection::open(&db_path).map_err(|e| format!("Failed to open database: {}", e))?;

    // Enable WAL mode for better performance
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;")
        .map_err(|e| format!("Failed to set pragmas: {}", e))?;

    register_custom_functions(&conn)?;
    run_migrations(&conn)?;
    Ok(conn)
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
const MIGRATIONS: [(i64, &str); 11] = [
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
            let exists: bool = conn.query_row(
                "SELECT EXISTS (SELECT 1 FROM pragma_table_info(?1) WHERE name = ?2)",
                [table, column],
                |row| row.get(0),
            )?;
            if exists {
                continue;
            }
        }
        kept.push_str(line);
        kept.push('\n');
    }
    Ok(kept)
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
            assert_eq!(get_schema_version(&conn), Ok(11));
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
        assert_eq!(get_schema_version(&conn), Ok(11));

        drop(conn);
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
        assert_eq!(get_schema_version(&conn), Ok(11));
    }
}
