//! Infrastructure layer — SQLite persistence, filesystem access, import/export.
//!
//! Dependency rule: this module implements domain/application interfaces.
//! It may import SQLx, filesystem crates, and PDF libraries.

pub mod app_db;
pub mod backup;
pub mod fs;
pub mod fountain;
pub mod pdf;
pub mod project_db;
