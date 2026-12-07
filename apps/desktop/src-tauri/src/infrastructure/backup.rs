//! Project backup, restore, and archive.

use crate::error::AppError;
use sqlx::SqlitePool;
use std::fs;
use std::path::{Path, PathBuf};

const KEEP_BACKUPS: usize = 5;

/// Create a timestamped backup of the project into `dest_dir`.
/// SQLite is snapshotted with `VACUUM INTO`; `project.json`, `assets/`,
/// and `exports/` are copied. The project's own `backups/` dir is not
/// copied. Returns the backup directory path.
pub async fn create_backup(
    project_dir: &Path,
    pool: &SqlitePool,
    dest_dir: &Path,
) -> Result<PathBuf, AppError> {
    let name = project_dir
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("project");
    #[allow(deprecated)]
    let fmt = time::format_description::parse("[year][month][day]-[hour][minute][second]")
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let ts = time::OffsetDateTime::now_utc()
        .format(&fmt)
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let backup_dir = dest_dir.join(format!("{name}-backup-{ts}"));

    if backup_dir.exists() {
        return Err(AppError::Validation(format!(
            "backup destination already exists: {}",
            backup_dir.display()
        )));
    }
    fs::create_dir_all(&backup_dir)?;

    // SQLite snapshot (consistent copy while WAL is active)
    let backup_db = backup_dir.join("project.sqlite");
    let db_url = backup_db.to_str().ok_or_else(|| AppError::Internal("path not UTF-8".into()))?;
    sqlx::query("VACUUM INTO ?")
        .bind(db_url)
        .execute(pool)
        .await
        .map_err(|e| AppError::Database(format!("vacuum into failed: {e}")))?;

    // project.json
    let manifest = project_dir.join("project.json");
    if manifest.exists() {
        fs::copy(&manifest, backup_dir.join("project.json"))?;
    }

    // assets/ and exports/
    for dir in ["assets", "exports"] {
        let src = project_dir.join(dir);
        if src.is_dir() {
            copy_dir_recursive(&src, &backup_dir.join(dir))?;
        }
    }

    Ok(backup_dir)
}

fn copy_dir_recursive(src: &Path, dest: &Path) -> Result<(), AppError> {
    fs::create_dir_all(dest)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let path = entry.path();
        // Skip symlinks
        if path.is_symlink() {
            continue;
        }
        if path.is_dir() {
            copy_dir_recursive(&path, &dest.join(entry.file_name()))?;
        } else {
            fs::copy(&path, dest.join(entry.file_name()))?;
        }
    }
    Ok(())
}

/// Keep only the newest `keep` backup directories in `dir` (lexicographic
/// timestamp sort). Returns names of removed backups.
pub fn rotate_backups(dir: &Path, keep: usize) -> Vec<String> {
    let mut entries: Vec<String> = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.contains("-backup-") && e.path().is_dir() {
                entries.push(name);
            }
        }
    }
    entries.sort(); // timestamps sort lexicographically
    let mut removed = Vec::new();
    while entries.len() > keep {
        let oldest = entries.remove(0);
        let _ = fs::remove_dir_all(dir.join(&oldest));
        removed.push(oldest);
    }
    removed
}

/// Run rotation with the default keep count.
pub fn rotate_default(dir: &Path) -> Vec<String> {
    rotate_backups(dir, KEEP_BACKUPS)
}

/// List backups in a directory (name only, newest last).
pub fn list_backups(dir: &Path) -> Vec<String> {
    let mut entries: Vec<String> = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.contains("-backup-") && e.path().is_dir() {
                entries.push(name);
            }
        }
    }
    entries.sort();
    entries
}

/// Restore a backup directory to a NEW location (never overwrites).
pub fn restore_backup(backup_dir: &Path, target_dir: &Path) -> Result<PathBuf, AppError> {
    if !backup_dir.join("project.json").exists() && !backup_dir.join("project.sqlite").exists() {
        return Err(AppError::Validation(
            "backup directory is not a valid FRAMEWRIGHT backup".into(),
        ));
    }
    if target_dir.exists() {
        return Err(AppError::Validation(format!(
            "restore target already exists: {}",
            target_dir.display()
        )));
    }
    fs::create_dir_all(target_dir)?;
    copy_dir_recursive(backup_dir, target_dir)?;
    Ok(target_dir.to_path_buf())
}

/// Zip the whole project directory (skipping `backups/` and junk files).
pub fn export_archive(project_dir: &Path, output_path: &Path) -> Result<(), AppError> {
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    let file = fs::File::create(output_path)?;
    let mut zip = ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    // Deterministic order: collect and sort relative paths first
    let mut files: Vec<(String, PathBuf)> = Vec::new();
    collect_files(project_dir, project_dir, &mut files)?;
    files.sort_by(|a, b| a.0.cmp(&b.0));

    for (rel, path) in files {
        if path.is_file() && !path.is_symlink() {
            zip.start_file(&rel, opts)
                .map_err(|e| AppError::Io(format!("zip entry failed: {e}")))?;
            let bytes = fs::read(&path)?;
            zip.write_all(&bytes)?;
        }
    }
    zip.finish().map_err(|e| AppError::Io(format!("zip finalize failed: {e}")))?;
    Ok(())
}

fn collect_files(root: &Path, dir: &Path, out: &mut Vec<(String, PathBuf)>) -> Result<(), AppError> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if name == "backups" || name == "node_modules" {
                continue;
            }
            collect_files(root, &path, out)?;
        } else if !name.starts_with('.') {
            let rel = path
                .strip_prefix(root)
                .map_err(|e| AppError::Internal(e.to_string()))?;
            out.push((rel.to_string_lossy().to_string(), path));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rotation_keeps_five() {
        let tmp = tempfile::tempdir().unwrap();
        for i in 0..8 {
            let d = tmp.path().join(format!("proj-backup-2025010{i}-120000"));
            fs::create_dir_all(&d).unwrap();
        }
        let removed = rotate_backups(tmp.path(), 5);
        assert_eq!(removed.len(), 3);
        assert_eq!(list_backups(tmp.path()).len(), 5);
    }

    #[test]
    fn restore_refuses_existing_target() {
        let tmp = tempfile::tempdir().unwrap();
        let backup = tmp.path().join("proj-backup-1");
        let target = tmp.path().join("target");
        fs::create_dir_all(&backup).unwrap();
        fs::create_dir_all(&target).unwrap();
        let result = restore_backup(&backup, &target);
        assert!(result.is_err());
    }
}
