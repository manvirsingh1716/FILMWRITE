//! Project lifecycle use-cases.
//!
//! `ProjectService` orchestrates filesystem, database, and in-memory state
//! to implement create_project, open_project, close_project, and
//! list_recent_projects. It does not import React, Tauri IPC, or UI types.

use crate::application::app_state::{AppState, OpenProject};
use crate::domain::project::{Project, ProjectManifest, RecentProject};
use crate::error::AppError;
use crate::infrastructure::{app_db, fs as project_fs, project_db};
use std::path::Path;
use time::OffsetDateTime;
use uuid::Uuid;

pub struct ProjectService<'a> {
    pub state: &'a AppState,
}

impl<'a> ProjectService<'a> {
    pub fn new(state: &'a AppState) -> Self {
        Self { state }
    }

    /// Create a new project at `location_path / sanitized(name)`.
    ///
    /// Steps:
    /// 1. Sanitize name → dir_name
    /// 2. Validate location is accessible
    /// 3. Create project directory structure
    /// 4. Open project.sqlite + run migrations
    /// 5. Write project_meta seed rows
    /// 6. Write project.json manifest
    /// 7. Upsert into app recent_projects
    /// 8. Register in AppState
    /// 9. Return Project
    pub async fn create_project(
        &self,
        name: &str,
        location_path: &str,
    ) -> Result<Project, AppError> {
        let dir_name = project_fs::sanitize_project_name(name)?;
        let location = Path::new(location_path);
        project_fs::validate_location(location)?;

        let project_path = project_fs::create_project_directory(location, &dir_name)?;
        let project_path_str = project_path
            .to_str()
            .ok_or_else(|| AppError::Validation("project path is not valid UTF-8".into()))?
            .to_string();

        let db_path = project_path.join("project.sqlite");
        let db_path_str = db_path
            .to_str()
            .ok_or_else(|| AppError::Internal("db path is not valid UTF-8".into()))?;

        let project_pool = project_db::open_project_db(db_path_str).await?;

        let project_id = Uuid::new_v4();
        let now = OffsetDateTime::now_utc();
        let schema_version = 1u32;

        project_db::init_project_meta(&project_pool, &project_id, name, schema_version, &now)
            .await?;

        let manifest = ProjectManifest {
            id: project_id,
            name: name.to_string(),
            schema_version,
            created_at: now,
        };
        project_fs::write_project_manifest(&project_path, &manifest)?;

        let recent = RecentProject {
            id: project_id,
            name: name.to_string(),
            path: project_path_str.clone(),
            last_opened_at: now,
            schema_version,
        };
        app_db::upsert_recent_project(&self.state.app_pool, &recent).await?;

        self.state
            .register_project(OpenProject {
                id: project_id,
                name: name.to_string(),
                path: project_path_str.clone(),
                pool: project_pool,
            })
            .await;

        Ok(Project {
            id: project_id,
            name: name.to_string(),
            path: project_path_str,
            schema_version,
            created_at: now,
        })
    }

    /// Open an existing project from `path`.
    ///
    /// Steps:
    /// 1. Read and validate project.json
    /// 2. Check single-writer guard
    /// 3. Open project.sqlite + run any pending migrations
    /// 4. Update recent_projects with current timestamp
    /// 5. Register in AppState
    /// 6. Return Project (using SQLite as source of truth for name)
    pub async fn open_project(&self, path: &str) -> Result<Project, AppError> {
        let project_path = Path::new(path);

        if !project_path.exists() {
            return Err(AppError::NotFound(format!("path does not exist: {path}")));
        }

        // Single-writer guard: if already open, return existing metadata
        if self.state.is_path_open(path).await {
            let manifest = project_fs::read_project_manifest(project_path)?;
            let projects = self.state.open_projects.read().await;
            if let Some(open) = projects.values().find(|p| p.path == path) {
                return Ok(Project {
                    id: open.id,
                    name: open.name.clone(),
                    path: path.to_string(),
                    schema_version: manifest.schema_version,
                    created_at: manifest.created_at,
                });
            }
        }

        let manifest = project_fs::read_project_manifest(project_path)?;

        let db_path = project_path.join("project.sqlite");
        let db_path_str = db_path
            .to_str()
            .ok_or_else(|| AppError::Internal("db path is not valid UTF-8".into()))?;

        let project_pool = project_db::open_project_db(db_path_str).await?;

        // SQLite is source of truth for name
        let name = project_db::get_project_meta(&project_pool, "name")
            .await?
            .unwrap_or_else(|| manifest.name.clone());

        let now = OffsetDateTime::now_utc();
        let recent = RecentProject {
            id: manifest.id,
            name: name.clone(),
            path: path.to_string(),
            last_opened_at: now,
            schema_version: manifest.schema_version,
        };
        app_db::upsert_recent_project(&self.state.app_pool, &recent).await?;

        self.state
            .register_project(OpenProject {
                id: manifest.id,
                name: name.clone(),
                path: path.to_string(),
                pool: project_pool,
            })
            .await;

        Ok(Project {
            id: manifest.id,
            name,
            path: path.to_string(),
            schema_version: manifest.schema_version,
            created_at: manifest.created_at,
        })
    }

    /// Close an open project (removes from AppState, closes pool).
    pub async fn close_project(&self, project_id: Uuid) -> Result<(), AppError> {
        self.state.unregister_project(project_id).await;
        Ok(())
    }

    /// List all recent projects from the app-level database.
    pub async fn list_recent_projects(&self) -> Result<Vec<RecentProject>, AppError> {
        app_db::list_recent_projects(&self.state.app_pool).await
    }

    /// Remove a project path from the recent list (does not delete files).
    pub async fn remove_from_recent(&self, path: &str) -> Result<(), AppError> {
        app_db::remove_recent_project(&self.state.app_pool, path).await
    }
}
