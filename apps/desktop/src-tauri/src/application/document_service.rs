//! Document CRUD use-cases.

use crate::application::app_state::AppState;
use crate::domain::document::Document;
use crate::error::AppError;
use crate::infrastructure::project_db;
use time::OffsetDateTime;
use uuid::Uuid;

pub struct DocumentService<'a> {
    pub state: &'a AppState,
}

impl<'a> DocumentService<'a> {
    pub fn new(state: &'a AppState) -> Self {
        Self { state }
    }

    /// Create a new document in the given project.
    pub async fn create_document(
        &self,
        project_id: Uuid,
        name: &str,
    ) -> Result<Document, AppError> {
        if name.trim().is_empty() {
            return Err(AppError::Validation("Document name cannot be empty".into()));
        }
        if name.len() > 200 {
            return Err(AppError::Validation(
                "Document name must be 200 characters or fewer".into(),
            ));
        }

        let pool = self.state.get_project_pool(project_id).await?;
        let now = OffsetDateTime::now_utc();
        let doc = Document {
            id: Uuid::new_v4(),
            project_id,
            name: name.trim().to_string(),
            created_at: now,
            updated_at: now,
            word_count: 0,
            page_count: 0,
        };
        project_db::create_document(&pool, &doc).await?;
        Ok(doc)
    }

    /// List all documents in a project.
    pub async fn list_documents(&self, project_id: Uuid) -> Result<Vec<Document>, AppError> {
        let pool = self.state.get_project_pool(project_id).await?;
        project_db::list_documents(&pool, &project_id).await
    }

    /// Rename a document.
    pub async fn rename_document(
        &self,
        project_id: Uuid,
        doc_id: Uuid,
        new_name: &str,
    ) -> Result<Document, AppError> {
        if new_name.trim().is_empty() {
            return Err(AppError::Validation(
                "Document name cannot be empty".into(),
            ));
        }
        if new_name.len() > 200 {
            return Err(AppError::Validation(
                "Document name must be 200 characters or fewer".into(),
            ));
        }
        let pool = self.state.get_project_pool(project_id).await?;
        project_db::rename_document(&pool, &doc_id, new_name.trim()).await
    }

    /// Delete a document permanently.
    pub async fn delete_document(
        &self,
        project_id: Uuid,
        doc_id: Uuid,
    ) -> Result<(), AppError> {
        let pool = self.state.get_project_pool(project_id).await?;
        project_db::delete_document(&pool, &doc_id).await
    }

    /// Save screenplay content for a document.
    /// `content_json` must be valid JSON (checked by callers). Max 50 MB.
    pub async fn save_document(
        &self,
        project_id: Uuid,
        doc_id: Uuid,
        content_json: &str,
        word_count: u32,
        page_count: u32,
    ) -> Result<(), AppError> {
        const MAX_CONTENT_BYTES: usize = 50 * 1024 * 1024; // 50 MB
        if content_json.len() > MAX_CONTENT_BYTES {
            return Err(AppError::Validation(
                "Document content exceeds the 50 MB limit".into(),
            ));
        }
        // Validate it is at least parseable JSON
        serde_json::from_str::<serde_json::Value>(content_json)
            .map_err(|e| AppError::Validation(format!("content_json is not valid JSON: {e}")))?;

        let pool = self.state.get_project_pool(project_id).await?;
        project_db::save_document_content(&pool, &doc_id, content_json, word_count, page_count)
            .await
    }

    /// Load the serialized screenplay content for a document.
    pub async fn load_document(
        &self,
        project_id: Uuid,
        doc_id: Uuid,
    ) -> Result<crate::domain::document::DocumentContent, AppError> {
        tracing::debug!("load_document: getting pool for project {project_id}");
        let pool = self.state.get_project_pool(project_id).await?;
        tracing::debug!("load_document: got pool, querying content for doc {doc_id}");
        let result = project_db::get_document_content(&pool, &doc_id).await?;
        tracing::debug!("load_document: query complete, result is_some={}", result.is_some());
        // A new document has no content yet — return empty content instead of NotFound
        let (content_json, schema_version) = result.unwrap_or((None, 1));
        Ok(crate::domain::document::DocumentContent {
            id: doc_id,
            project_id,
            schema_version,
            content_json,
        })
    }
}
