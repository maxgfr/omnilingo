use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

use crate::BaseDirState;

/// Write a text file the user asked for into their downloads folder and return its
/// path. The macOS webview cancels the downloads a page starts by itself.
#[tauri::command]
pub fn save_export(app: AppHandle, file_name: String, content: String) -> Result<String, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    write_new_file(&dir, &file_name, &content)
        .map(|path| path.display().to_string())
        .map_err(|e| format!("Could not write to {}: {}", dir.display(), e))
}

/// The copies of the database kept before the updates that removed data.
#[tauri::command]
pub fn get_update_copies(base_dir: State<'_, BaseDirState>) -> Vec<String> {
    crate::db::copies(&base_dir.0).iter().map(|path| path.display().to_string()).collect()
}

/// Never replaces a file: "name.md", then "name (2).md"…
fn write_new_file(dir: &Path, file_name: &str, content: &str) -> std::io::Result<PathBuf> {
    let safe = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_');
    let stem = file_name.strip_suffix(".md").unwrap_or_default();
    if stem.is_empty() || !stem.chars().all(safe) {
        return Err(std::io::Error::new(ErrorKind::InvalidInput, "invalid file name"));
    }
    for copy in 1..100 {
        let name = if copy == 1 { format!("{stem}.md") } else { format!("{stem} ({copy}).md") };
        let path = dir.join(name);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                file.write_all(content.as_bytes())?;
                return Ok(path);
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(ErrorKind::AlreadyExists.into())
}

#[cfg(test)]
mod tests {
    use super::write_new_file;

    #[test]
    fn exports_next_to_the_previous_one_and_nowhere_else() {
        let dir = std::env::temp_dir().join(format!("omnilingo-export-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let first = write_new_file(&dir, "conversation-2026-01-31.md", "one").unwrap();
        let second = write_new_file(&dir, "conversation-2026-01-31.md", "two").unwrap();
        assert_eq!(std::fs::read_to_string(first).unwrap(), "one");
        assert_eq!(std::fs::read_to_string(second).unwrap(), "two");
        for name in ["../outside.md", "script.sh", ".md", "a/b.md"] {
            assert!(write_new_file(&dir, name, "").is_err(), "{name}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
