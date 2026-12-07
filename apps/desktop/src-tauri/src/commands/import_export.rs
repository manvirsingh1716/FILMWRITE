//! Tauri commands for Fountain/plain-text import, export, and backups.

use crate::application::app_state::AppState;
use crate::domain::document::Document;
use crate::error::AppError;
use crate::infrastructure::fountain;
use crate::infrastructure::project_db;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::Path;
use tauri::State;
use time::OffsetDateTime;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct ImportFountainFileRequest {
    pub project_id: String,
    pub file_path: String,
    #[serde(default)]
    pub document_name: String,
}

#[derive(Debug, Serialize)]
pub struct ImportResultDto {
    pub document: Document,
    pub element_counts: fountain::ElementCounts,
    pub warnings: Vec<fountain::ImportWarning>,
}

#[derive(Debug, Deserialize)]
pub struct ExportFountainFileRequest {
    pub project_id: String,
    pub doc_id: String,
    pub output_path: String,
    #[serde(default)] pub title: String,
    #[serde(default)] pub author: String,
    #[serde(default)] pub contact: String,
    #[serde(default)] pub draft_date: String,
}

#[derive(Debug, Serialize)]
pub struct ExportFileResult {
    pub output_path: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct BackupProjectRequest {
    pub project_id: String,
    #[serde(default)]
    pub destination_dir: String,
}

#[derive(Debug, Serialize)]
pub struct BackupResult {
    pub backup_dir: String,
    pub rotated: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct RestoreBackupRequest {
    pub backup_path: String,
    pub target_dir: String,
}

#[derive(Debug, Serialize)]
pub struct RestoreResult {
    pub restored_to: String,
}

#[derive(Debug, Deserialize)]
pub struct ExportArchiveRequest {
    pub project_id: String,
    pub output_path: String,
}

#[derive(Debug, Deserialize)]
pub struct ListBackupsRequest {
    pub project_id: String,
}

#[derive(Debug, Serialize)]
pub struct BackupInfo {
    pub name: String,
}

/// Import a Fountain file as a new document in the project.
#[tauri::command]
pub async fn import_fountain_file(
    request: ImportFountainFileRequest,
    state: State<'_, AppState>,
) -> Result<ImportResultDto, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;

    let source = std::fs::read_to_string(&request.file_path)?;
    let result = fountain::import_fountain(&source);

    let name = if request.document_name.trim().is_empty() {
        Path::new(&request.file_path)
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or("Imported Screenplay")
            .to_string()
    } else {
        request.document_name.trim().to_string()
    };

    let now = OffsetDateTime::now_utc();
    let doc = Document {
        id: Uuid::new_v4(),
        project_id,
        name,
        created_at: now,
        updated_at: now,
        word_count: 0,
        page_count: 0,
    };

    let pool = state.get_project_pool(project_id).await?;
    project_db::create_document(&pool, &doc).await?;
    project_db::save_document_content(&pool, &doc.id, &result.content_json, 0, 0).await?;

    Ok(ImportResultDto {
        document: doc,
        element_counts: result.element_counts,
        warnings: result.warnings,
    })
}

/// Import a plain-text file with heuristic element detection.
#[tauri::command]
pub async fn import_text_file(
    request: ImportFountainFileRequest,
    state: State<'_, AppState>,
) -> Result<ImportResultDto, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;

    let source = std::fs::read_to_string(&request.file_path)?;
    let result = fountain::import_plain_text(&source);

    let name = if request.document_name.trim().is_empty() {
        Path::new(&request.file_path)
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or("Imported Screenplay")
            .to_string()
    } else {
        request.document_name.trim().to_string()
    };

    let now = OffsetDateTime::now_utc();
    let doc = Document {
        id: Uuid::new_v4(),
        project_id,
        name,
        created_at: now,
        updated_at: now,
        word_count: 0,
        page_count: 0,
    };

    let pool = state.get_project_pool(project_id).await?;
    project_db::create_document(&pool, &doc).await?;
    project_db::save_document_content(&pool, &doc.id, &result.content_json, 0, 0).await?;

    Ok(ImportResultDto {
        document: doc,
        element_counts: result.element_counts,
        warnings: result.warnings,
    })
}

/// Load content from the DB for export.
async fn load_content_for_export(
    state: &State<'_, AppState>,
    project_id: Uuid,
    doc_id: Uuid,
) -> Result<String, AppError> {
    let pool = state.get_project_pool(project_id).await?;
    let (content, _) = project_db::get_document_content(&pool, &doc_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("document {doc_id}")))?;
    content.ok_or_else(|| AppError::Validation("document has never been saved".into()))
}

fn atomic_write(path: &str, bytes: &[u8]) -> Result<(), AppError> {
    let out = Path::new(path);
    let parent = out
        .parent()
        .ok_or_else(|| AppError::Validation("bad output path".into()))?;
    let tmp = parent.join(format!(
        ".{}.tmp-{}",
        out.file_name().and_then(|n| n.to_str()).unwrap_or("export"),
        Uuid::new_v4()
    ));
    {
        let mut f = std::fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    std::fs::rename(&tmp, out).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        AppError::Io(format!("export rename failed: {e}"))
    })
}

/// Export the document as a Fountain file.
#[tauri::command]
pub async fn export_fountain_file(
    request: ExportFountainFileRequest,
    state: State<'_, AppState>,
) -> Result<ExportFileResult, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let doc_id = Uuid::parse_str(&request.doc_id)
        .map_err(|_| AppError::Validation("invalid doc_id UUID".into()))?;

    let content = load_content_for_export(&state, project_id, doc_id).await?;

    let title = fountain::TitlePageAst {
        title: request.title,
        author: request.author,
        draft_date: request.draft_date,
        contact: request.contact,
        ..Default::default()
    };
    let text = fountain::export_fountain(&content, &title)
        .map_err(|w| AppError::Validation(w.join("; ")))?;

    atomic_write(&request.output_path, text.as_bytes())?;
    Ok(ExportFileResult {
        output_path: request.output_path,
        warnings: Vec::new(),
    })
}

/// Export the document as plain text.
#[tauri::command]
pub async fn export_text_file(
    request: ExportFountainFileRequest,
    state: State<'_, AppState>,
) -> Result<ExportFileResult, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let doc_id = Uuid::parse_str(&request.doc_id)
        .map_err(|_| AppError::Validation("invalid doc_id UUID".into()))?;

    let content = load_content_for_export(&state, project_id, doc_id).await?;

    let title = fountain::TitlePageAst {
        title: request.title,
        author: request.author,
        ..Default::default()
    };
    let text = fountain::export_plain_text(&content, &title)
        .map_err(|w| AppError::Validation(w.join("; ")))?;

    atomic_write(&request.output_path, text.as_bytes())?;
    Ok(ExportFileResult {
        output_path: request.output_path,
        warnings: Vec::new(),
    })
}

/// Create a manual backup of a project.
#[tauri::command]
pub async fn backup_project(
    request: BackupProjectRequest,
    state: State<'_, AppState>,
) -> Result<BackupResult, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;

    let pool = state.get_project_pool(project_id).await?;
    let project_dir = find_project_dir(&state, project_id).await?;

    let dest = if request.destination_dir.trim().is_empty() {
        project_dir.join("backups")
    } else {
        Path::new(&request.destination_dir).to_path_buf()
    };
    std::fs::create_dir_all(&dest)?;

    let backup_dir = crate::infrastructure::backup::create_backup(&project_dir, &pool, &dest)
        .await?;

    let rotated = crate::infrastructure::backup::rotate_default(&dest);

    Ok(BackupResult {
        backup_dir: backup_dir.to_string_lossy().to_string(),
        rotated,
    })
}

/// Restore a backup into a NEW directory.
#[tauri::command]
pub async fn restore_backup(request: RestoreBackupRequest) -> Result<RestoreResult, AppError> {
    let restored =
        crate::infrastructure::backup::restore_backup(Path::new(&request.backup_path), Path::new(&request.target_dir))?;
    Ok(RestoreResult {
        restored_to: restored.to_string_lossy().to_string(),
    })
}

/// Export the whole project as a zip archive.
#[tauri::command]
pub async fn export_project_archive(
    request: ExportArchiveRequest,
    state: State<'_, AppState>,
) -> Result<ExportFileResult, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let _ = state.get_project_pool(project_id).await?;

    let project_dir = find_project_dir(&state, project_id).await?;
    crate::infrastructure::backup::export_archive(&project_dir, Path::new(&request.output_path))?;

    Ok(ExportFileResult {
        output_path: request.output_path,
        warnings: Vec::new(),
    })
}

/// List internal backups for a project.
#[tauri::command]
pub async fn list_backups(
    request: ListBackupsRequest,
    state: State<'_, AppState>,
) -> Result<Vec<BackupInfo>, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let project_dir = find_project_dir(&state, project_id).await?;
    let backups_dir = project_dir.join("backups");
    let names = crate::infrastructure::backup::list_backups(&backups_dir);
    Ok(names.into_iter().map(|name| BackupInfo { name }).collect())
}

/// Find the on-disk directory for an open project.
async fn find_project_dir(
    state: &State<'_, AppState>,
    project_id: Uuid,
) -> Result<std::path::PathBuf, AppError> {
    let projects = state.open_projects.read().await;
    projects
        .get(&project_id)
        .map(|p| std::path::PathBuf::from(&p.path))
        .ok_or_else(|| AppError::NotFound(format!("project {project_id} is not open")))
}
