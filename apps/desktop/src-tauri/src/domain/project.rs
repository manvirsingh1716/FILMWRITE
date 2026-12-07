//! Pure domain types for projects.

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

/// A FRAMEWRIGHT project — the top-level container for screenplay documents.
///
/// This is a pure domain type. It carries no SQLx row derives or Tauri IPC
/// derives. Infrastructure adapts from SQLite rows to this type; commands
/// serialize this type to JSON for the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: Uuid,
    pub name: String,
    /// Absolute path to the project directory on disk.
    pub path: String,
    pub schema_version: u32,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}

/// A lightweight record used for the recent-projects list.
/// Stored in the app-level database, not in a project's own SQLite.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentProject {
    pub id: Uuid,
    pub name: String,
    pub path: String,
    #[serde(with = "time::serde::rfc3339")]
    pub last_opened_at: OffsetDateTime,
    pub schema_version: u32,
}

/// The manifest written to `project.json`.
/// Human-readable; SQLite is the source of truth.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectManifest {
    pub id: Uuid,
    pub name: String,
    #[serde(rename = "schemaVersion")]
    pub schema_version: u32,
    #[serde(rename = "createdAt", with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}
