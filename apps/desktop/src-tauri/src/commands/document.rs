//! Tauri commands for document CRUD.

use crate::application::app_state::AppState;
use crate::application::document_service::DocumentService;
use crate::domain::document::Document;
use crate::error::AppError;
use serde::Deserialize;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct CreateDocumentRequest {
    pub project_id: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct ListDocumentsRequest {
    pub project_id: String,
}

#[derive(Debug, Deserialize)]
pub struct RenameDocumentRequest {
    pub project_id: String,
    pub doc_id: String,
    pub new_name: String,
}

#[derive(Debug, Deserialize)]
pub struct DeleteDocumentRequest {
    pub project_id: String,
    pub doc_id: String,
}

/// Create a new screenplay document within a project.
#[tauri::command]
pub async fn create_document(
    request: CreateDocumentRequest,
    state: State<'_, AppState>,
) -> Result<Document, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let service = DocumentService::new(&state);
    service.create_document(project_id, &request.name).await
}

/// List all documents in a project.
#[tauri::command]
pub async fn list_documents(
    request: ListDocumentsRequest,
    state: State<'_, AppState>,
) -> Result<Vec<Document>, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let service = DocumentService::new(&state);
    service.list_documents(project_id).await
}

/// Rename a document.
#[tauri::command]
pub async fn rename_document(
    request: RenameDocumentRequest,
    state: State<'_, AppState>,
) -> Result<Document, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let doc_id = Uuid::parse_str(&request.doc_id)
        .map_err(|_| AppError::Validation("invalid doc_id UUID".into()))?;
    let service = DocumentService::new(&state);
    service.rename_document(project_id, doc_id, &request.new_name).await
}

/// Delete a document permanently. Confirmation must happen in the UI before calling this.
#[tauri::command]
pub async fn delete_document(
    request: DeleteDocumentRequest,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let doc_id = Uuid::parse_str(&request.doc_id)
        .map_err(|_| AppError::Validation("invalid doc_id UUID".into()))?;
    let service = DocumentService::new(&state);
    service.delete_document(project_id, doc_id).await
}

#[derive(Debug, Deserialize)]
pub struct SaveDocumentRequest {
    pub project_id: String,
    pub doc_id: String,
    pub content_json: String,
    pub word_count: u32,
    pub page_count: u32,
}

#[derive(Debug, Deserialize)]
pub struct LoadDocumentRequest {
    pub project_id: String,
    pub doc_id: String,
}

/// Save screenplay content for a document.
#[tauri::command]
pub async fn save_document(
    request: SaveDocumentRequest,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let doc_id = Uuid::parse_str(&request.doc_id)
        .map_err(|_| AppError::Validation("invalid doc_id UUID".into()))?;
    let service = DocumentService::new(&state);
    service
        .save_document(project_id, doc_id, &request.content_json, request.word_count, request.page_count)
        .await
}

/// Load the serialized screenplay content for a document.
#[tauri::command]
pub async fn load_document(
    request: LoadDocumentRequest,
    state: State<'_, AppState>,
) -> Result<crate::domain::document::DocumentContent, AppError> {
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let doc_id = Uuid::parse_str(&request.doc_id)
        .map_err(|_| AppError::Validation("invalid doc_id UUID".into()))?;
    let service = DocumentService::new(&state);
    service.load_document(project_id, doc_id).await
}
