//! Typed error type for all Tauri commands.
//!
//! `AppError` is returned from every `#[tauri::command]` function.
//! Tauri serializes it to JSON and sends it to the frontend as the
//! `Err` branch of an `invoke()` call.
//!
//! The `#[serde(tag = "code", content = "message")]` attribute produces
//! JSON like `{ "code": "NotFound", "message": "project not found" }`,
//! which the frontend's `AppErrorSchema` (in shared-contracts) can parse.

use serde::Serialize;
use thiserror::Error;

/// All errors that can be returned to the frontend via Tauri IPC.
///
/// Every variant carries a human-readable message string. The `code` field
/// (the variant name) lets the frontend branch on error type without
/// string matching.
#[derive(Debug, Error, Serialize)]
#[serde(tag = "code", content = "message")]
pub enum AppError {
    /// A requested resource (project, document, file) was not found.
    #[error("not found: {0}")]
    NotFound(String),

    /// The operation was refused due to filesystem or OS permissions.
    #[error("permission denied: {0}")]
    PermissionDenied(String),

    /// Input validation failed.
    #[error("validation error: {0}")]
    Validation(String),

    /// A filesystem I/O error occurred.
    #[error("io error: {0}")]
    Io(String),

    /// A database error occurred.
    #[error("database error: {0}")]
    Database(String),

    /// A serialization or deserialization error occurred.
    #[error("serialization error: {0}")]
    Serialization(String),

    /// An unexpected internal error occurred. Use sparingly.
    #[error("internal error: {0}")]
    Internal(String),
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        match e.kind() {
            std::io::ErrorKind::NotFound => Self::NotFound(e.to_string()),
            std::io::ErrorKind::PermissionDenied => Self::PermissionDenied(e.to_string()),
            _ => Self::Io(e.to_string()),
        }
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        match &e {
            sqlx::Error::RowNotFound => Self::NotFound("row not found".into()),
            _ => Self::Database(e.to_string()),
        }
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::Serialization(e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_error_serializes_with_code_and_message() {
        let err = AppError::NotFound("project-123 not found".into());
        let json = serde_json::to_string(&err).expect("should serialize");
        assert!(json.contains("\"code\":\"NotFound\""), "got: {json}");
        assert!(json.contains("\"message\":"), "got: {json}");
    }

    #[test]
    fn all_variants_serialize_without_panic() {
        let variants: Vec<AppError> = vec![
            AppError::NotFound("x".into()),
            AppError::PermissionDenied("x".into()),
            AppError::Validation("x".into()),
            AppError::Io("x".into()),
            AppError::Database("x".into()),
            AppError::Serialization("x".into()),
            AppError::Internal("x".into()),
        ];
        for v in variants {
            let result = serde_json::to_string(&v);
            assert!(result.is_ok(), "failed to serialize: {v:?}");
        }
    }

    #[test]
    fn io_not_found_converts_to_app_error_not_found() {
        let io_err = std::io::Error::new(std::io::ErrorKind::NotFound, "file missing");
        let app_err = AppError::from(io_err);
        assert!(matches!(app_err, AppError::NotFound(_)));
    }

    #[test]
    fn io_permission_denied_converts_correctly() {
        let io_err = std::io::Error::new(std::io::ErrorKind::PermissionDenied, "access denied");
        let app_err = AppError::from(io_err);
        assert!(matches!(app_err, AppError::PermissionDenied(_)));
    }

    #[test]
    fn app_error_json_matches_frontend_contract() {
        // The frontend AppErrorSchema expects: { "code": "...", "message": "..." }
        // Verify each variant produces this exact shape.
        let variants = vec![
            (AppError::NotFound("x".into()), "NotFound"),
            (AppError::PermissionDenied("x".into()), "PermissionDenied"),
            (AppError::Validation("x".into()), "Validation"),
            (AppError::Io("x".into()), "Io"),
            (AppError::Database("x".into()), "Database"),
            (AppError::Serialization("x".into()), "Serialization"),
            (AppError::Internal("x".into()), "Internal"),
        ];
        for (err, expected_code) in variants {
            let json: serde_json::Value = serde_json::to_value(&err).expect("should serialize");
            assert_eq!(
                json["code"].as_str(),
                Some(expected_code),
                "code mismatch for {expected_code}"
            );
            assert!(
                json["message"].is_string(),
                "message should be a string for {expected_code}"
            );
            // Ensure no extra top-level fields
            assert_eq!(
                json.as_object().map(|o| o.len()),
                Some(2),
                "should have exactly 'code' and 'message' fields for {expected_code}"
            );
        }
    }
}
