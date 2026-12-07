//! Tauri command handlers.
//!
//! Each public function in this module is exposed to the frontend via Tauri IPC.
//! All commands must:
//! - Accept validated request types (derived from Serde Deserialize).
//! - Return `Result<T, AppError>` — never panic, never return raw errors.
//! - Be `async` by default for consistency and to avoid blocking the UI thread.
//!
//! Command names must match what the frontend calls in `lib/tauri.ts`.

pub mod document;
pub mod export;
pub mod import_export;
pub mod project;

use crate::error::AppError;
use serde::{Deserialize, Serialize};

/// Request payload for the `ping` command.
#[derive(Debug, Deserialize)]
pub struct PingRequest {
    pub message: String,
}

/// Response payload for the `ping` command.
#[derive(Debug, Serialize)]
pub struct PingResponse {
    /// Echoes back the request message.
    pub echo: String,
    /// Current Unix time in milliseconds (from `SystemTime`).
    pub timestamp_ms: u64,
}

/// Proves the Rust→JavaScript IPC roundtrip works.
///
/// Echoes the request message back and includes the current timestamp.
/// Used in `App.tsx` to confirm the backend is reachable on startup.
#[tauri::command]
pub async fn ping(request: PingRequest) -> Result<PingResponse, AppError> {
    let timestamp_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| AppError::Internal(format!("system time error: {e}")))?
        .as_millis() as u64;

    Ok(PingResponse {
        echo: request.message,
        timestamp_ms,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn ping_echoes_message() {
        let req = PingRequest {
            message: "hello from tests".into(),
        };
        let result = ping(req).await;
        assert!(result.is_ok(), "ping should succeed");
        let response = result.unwrap();
        assert_eq!(response.echo, "hello from tests");
    }

    #[tokio::test]
    async fn ping_returns_nonzero_timestamp() {
        let req = PingRequest {
            message: "timestamp test".into(),
        };
        let response = ping(req).await.unwrap();
        assert!(response.timestamp_ms > 0, "timestamp should be nonzero");
    }

    #[tokio::test]
    async fn ping_handles_empty_message() {
        let req = PingRequest {
            message: String::new(),
        };
        let response = ping(req).await.unwrap();
        assert_eq!(response.echo, "");
    }
}
