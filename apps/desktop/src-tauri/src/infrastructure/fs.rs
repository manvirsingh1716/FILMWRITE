//! Filesystem operations for FRAMEWRIGHT project management.
//!
//! All filesystem operations are confined to paths explicitly provided
//! by the user (project location). No arbitrary path traversal.

use crate::domain::project::ProjectManifest;
use crate::error::AppError;
use std::path::{Path, PathBuf};

/// Sanitize a user-supplied project name for use as a directory name.
///
/// Rules:
/// 1. Strip leading/trailing whitespace.
/// 2. Replace any character that is NOT alphanumeric, space, hyphen, underscore,
///    or period with `_`.
/// 3. Collapse consecutive underscores into one.
/// 4. Truncate to 100 bytes (UTF-8).
/// 5. Return `AppError::Validation` if the result is empty.
/// 6. Return `AppError::Validation` if the result is "." or "..".
pub fn sanitize_project_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Project name cannot be empty".into()));
    }

    // Replace disallowed characters with underscore
    let sanitized: String = trimmed
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();

    // Collapse consecutive underscores
    let mut result = String::with_capacity(sanitized.len());
    let mut last_was_underscore = false;
    for c in sanitized.chars() {
        if c == '_' {
            if !last_was_underscore {
                result.push(c);
            }
            last_was_underscore = true;
        } else {
            result.push(c);
            last_was_underscore = false;
        }
    }

    // Truncate to 100 bytes
    let mut truncated = String::new();
    let mut byte_count = 0;
    for c in result.chars() {
        let char_len = c.len_utf8();
        if byte_count + char_len > 100 {
            break;
        }
        truncated.push(c);
        byte_count += char_len;
    }

    let final_name = truncated.trim().to_string();

    if final_name.is_empty() {
        return Err(AppError::Validation(
            "Project name contains no valid characters".into(),
        ));
    }
    if final_name == "." || final_name == ".." {
        return Err(AppError::Validation(
            "Project name cannot be '.' or '..'".into(),
        ));
    }

    Ok(final_name)
}

/// Create the project directory structure at `location / sanitized_name`.
///
/// Creates:
/// - `<location>/<dir_name>/`
/// - `<location>/<dir_name>/assets/references/`
/// - `<location>/<dir_name>/exports/`
/// - `<location>/<dir_name>/backups/`
///
/// Returns the path to the created project directory.
pub fn create_project_directory(location: &Path, dir_name: &str) -> Result<PathBuf, AppError> {
    let project_path = location.join(dir_name);

    if project_path.exists() {
        return Err(AppError::Validation(format!(
            "A project already exists at: {}",
            project_path.display()
        )));
    }

    std::fs::create_dir_all(&project_path)?;
    std::fs::create_dir_all(project_path.join("assets").join("references"))?;
    std::fs::create_dir_all(project_path.join("exports"))?;
    std::fs::create_dir_all(project_path.join("backups"))?;

    Ok(project_path)
}

/// Write a `project.json` manifest to the project directory.
pub fn write_project_manifest(
    project_dir: &Path,
    manifest: &ProjectManifest,
) -> Result<(), AppError> {
    let manifest_path = project_dir.join("project.json");
    let json = serde_json::to_string_pretty(manifest)?;

    // Write to temp file then rename for atomicity
    let tmp_path = project_dir.join(".project.json.tmp");
    std::fs::write(&tmp_path, &json)?;
    std::fs::rename(&tmp_path, &manifest_path)?;

    Ok(())
}

/// Read and parse `project.json` from a project directory.
pub fn read_project_manifest(project_dir: &Path) -> Result<ProjectManifest, AppError> {
    let manifest_path = project_dir.join("project.json");

    if !manifest_path.exists() {
        return Err(AppError::NotFound(format!(
            "project.json not found at: {}",
            manifest_path.display()
        )));
    }

    let json = std::fs::read_to_string(&manifest_path)?;
    let manifest: ProjectManifest = serde_json::from_str(&json)
        .map_err(|e| AppError::Serialization(format!("invalid project.json: {e}")))?;

    Ok(manifest)
}

/// Validate that a path is an accessible directory where files can be created.
pub fn validate_location(path: &Path) -> Result<(), AppError> {
    if !path.exists() {
        return Err(AppError::NotFound(format!(
            "Location does not exist: {}",
            path.display()
        )));
    }
    if !path.is_dir() {
        return Err(AppError::Validation(format!(
            "Location is not a directory: {}",
            path.display()
        )));
    }
    // Check write permission by attempting to create a temp file
    let test_path = path.join(".framewright_write_test");
    std::fs::write(&test_path, b"").map_err(|_| {
        AppError::PermissionDenied(format!(
            "Cannot write to location: {}",
            path.display()
        ))
    })?;
    std::fs::remove_file(&test_path).ok();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_strips_whitespace() {
        assert_eq!(
            sanitize_project_name("  My Project  ").unwrap(),
            "My Project"
        );
    }

    #[test]
    fn sanitize_replaces_disallowed_chars() {
        let result = sanitize_project_name("My/Project\\Name").unwrap();
        assert!(!result.contains('/'));
        assert!(!result.contains('\\'));
    }

    #[test]
    fn sanitize_collapses_underscores() {
        let result = sanitize_project_name("My///Project").unwrap();
        assert!(!result.contains("__"), "got: {result}");
    }

    #[test]
    fn sanitize_rejects_empty() {
        assert!(sanitize_project_name("").is_err());
        assert!(sanitize_project_name("   ").is_err());
    }

    #[test]
    fn sanitize_rejects_dot_names() {
        assert!(sanitize_project_name(".").is_err());
        assert!(sanitize_project_name("..").is_err());
    }

    #[test]
    fn sanitize_truncates_to_100_bytes() {
        let long = "a".repeat(200);
        let result = sanitize_project_name(&long).unwrap();
        assert!(result.len() <= 100);
    }

    #[test]
    fn create_project_directory_creates_subdirs() {
        let tmp = tempfile::tempdir().unwrap();
        let path = create_project_directory(tmp.path(), "TestProject").unwrap();
        assert!(path.exists());
        assert!(path.join("assets").join("references").exists());
        assert!(path.join("exports").exists());
        assert!(path.join("backups").exists());
    }

    #[test]
    fn create_project_directory_errors_if_exists() {
        let tmp = tempfile::tempdir().unwrap();
        create_project_directory(tmp.path(), "TestProject").unwrap();
        let result = create_project_directory(tmp.path(), "TestProject");
        assert!(result.is_err());
    }
}
