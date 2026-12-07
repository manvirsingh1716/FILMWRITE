//! Tauri commands for project lifecycle.

use crate::application::app_state::AppState;
use crate::application::project_service::ProjectService;
use crate::domain::project::{Project, RecentProject};
use crate::error::AppError;
use serde::Deserialize;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct CreateProjectRequest {
    pub name: String,
    pub location_path: String,
}

#[derive(Debug, Deserialize)]
pub struct OpenProjectRequest {
    pub path: String,
}

#[derive(Debug, Deserialize)]
pub struct CloseProjectRequest {
    pub project_id: String,
}

#[derive(Debug, Deserialize)]
pub struct RemoveFromRecentRequest {
    pub path: String,
}

/// Create a new project directory, SQLite database, and manifest.
#[tauri::command]
pub async fn create_project(
    request: CreateProjectRequest,
    state: State<'_, AppState>,
) -> Result<Project, AppError> {
    if request.name.trim().is_empty() {
        return Err(AppError::Validation("Project name cannot be empty".into()));
    }
    if request.location_path.trim().is_empty() {
        return Err(AppError::Validation("Location path cannot be empty".into()));
    }
    let service = ProjectService::new(&state);
    service
        .create_project(&request.name, &request.location_path)
        .await
}

/// Open an existing project from a filesystem path.
#[tauri::command]
pub async fn open_project(
    request: OpenProjectRequest,
    state: State<'_, AppState>,
) -> Result<Project, AppError> {
    if request.path.trim().is_empty() {
        return Err(AppError::Validation("Path cannot be empty".into()));
    }
    let service = ProjectService::new(&state);
    service.open_project(&request.path).await
}

/// Close an open project (removes from AppState).
#[tauri::command]
pub async fn close_project(
    request: CloseProjectRequest,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let service = ProjectService::new(&state);
    service.close_project(project_id).await
}

/// List all recent projects from the app-level database.
#[tauri::command]
pub async fn list_recent_projects(
    state: State<'_, AppState>,
) -> Result<Vec<RecentProject>, AppError> {
    let service = ProjectService::new(&state);
    service.list_recent_projects().await
}

/// Remove a project path from the recent list (does not delete files).
#[tauri::command]
pub async fn remove_from_recent(
    request: RemoveFromRecentRequest,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let service = ProjectService::new(&state);
    service.remove_from_recent(&request.path).await
}
