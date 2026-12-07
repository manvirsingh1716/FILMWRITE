//! Pure domain types for screenplay documents.

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

/// A screenplay document within a FRAMEWRIGHT project.
///
/// In Milestone 1, `content` is absent — it is added in Milestone 2
/// when the editor schema is defined. Only metadata lives here for now.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Document {
    pub id: Uuid,
    pub project_id: Uuid,
    pub name: String,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339")]
    pub updated_at: OffsetDateTime,
    pub word_count: u32,
    pub page_count: u32,
}

/// The full content of a document, returned by load operations.
/// `content_json` is `None` if the document has never been saved.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentContent {
    pub id: Uuid,
    pub project_id: Uuid,
    pub schema_version: u32,
    /// ProseMirror JSON as a string. `None` for brand-new unsaved documents.
    pub content_json: Option<String>,
}
