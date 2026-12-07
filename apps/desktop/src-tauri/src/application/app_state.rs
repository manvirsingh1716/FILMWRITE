//! Shared application state managed by Tauri.
//!
//! `AppState` is registered with `tauri::Builder::manage()` and injected
//! into every Tauri command via `tauri::State<AppState>`. It owns:
//! - The app-level SQLite connection pool (recent projects list).
//! - A registry of open project pools (one per currently open project).

use crate::error::AppError;
use sqlx::SqlitePool;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use uuid::Uuid;

/// An open project tracked in memory.
#[derive(Debug)]
pub struct OpenProject {
    pub id: Uuid,
    pub name: String,
    pub path: String,
    pub pool: SqlitePool,
}

/// Application-wide shared state.
///
/// Wrapped in `Arc` so it can be cloned cheaply and shared across async tasks.
/// The inner `RwLock` allows concurrent reads from multiple commands while
/// serializing writes (project open/close).
#[derive(Debug, Clone)]
pub struct AppState {
    /// App-level database (recent projects list).
    pub app_pool: SqlitePool,
    /// Registry of currently open project connections.
    pub open_projects: Arc<RwLock<HashMap<Uuid, OpenProject>>>,
}

impl AppState {
    pub fn new(app_pool: SqlitePool) -> Self {
        Self {
            app_pool,
            open_projects: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    /// Register a newly opened project.
    pub async fn register_project(&self, project: OpenProject) {
        let mut projects = self.open_projects.write().await;
        projects.insert(project.id, project);
    }

    /// Unregister (close) a project. Closes the SQLite pool.
    pub async fn unregister_project(&self, project_id: Uuid) {
        let mut projects = self.open_projects.write().await;
        if let Some(open) = projects.remove(&project_id) {
            open.pool.close().await;
        }
    }

    /// Get a clone of the pool for an open project.
    pub async fn get_project_pool(&self, project_id: Uuid) -> Result<SqlitePool, AppError> {
        let projects = self.open_projects.read().await;
        projects
            .get(&project_id)
            .map(|p| p.pool.clone())
            .ok_or_else(|| AppError::NotFound(format!("project {project_id} is not open")))
    }

    /// Check if a project path is already open (single-writer guard).
    pub async fn is_path_open(&self, path: &str) -> bool {
        let projects = self.open_projects.read().await;
        projects.values().any(|p| p.path == path)
    }
}
