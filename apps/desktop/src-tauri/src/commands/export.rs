//! Tauri commands for PDF export and page counting.
//!
//! The pipeline (parse → layout → paginate → render) is shared by
//! `export_pdf`, `count_pages`, and `preview_pages`.

use crate::application::app_state::AppState;
use crate::error::AppError;
use crate::infrastructure::pdf::{
    layout, paginate, parse, render, title_page,
    title_page::TitlePageData,
};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::Path;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct ExportPdfRequest {
    pub project_id: String,
    pub doc_id: String,
    /// ProseMirror document JSON (live content from the editor)
    pub content_json: String,
    /// Title page fields
    pub title: String,
    pub written_by: String,
    pub author: String,
    pub contact: String,
    pub draft_date: String,
    /// Absolute output path chosen via the native save dialog
    pub output_path: String,
}

#[derive(Debug, Serialize)]
pub struct ExportPdfResult {
    pub pages: usize,
    pub output_path: String,
    pub duration_ms: u64,
    pub warnings: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct CountPagesRequest {
    pub content_json: String,
}

#[derive(Debug, Serialize)]
pub struct CountPagesResult {
    pub pages: usize,
}

#[derive(Debug, Deserialize)]
pub struct PreviewPagesRequest {
    pub content_json: String,
}

#[derive(Debug, Serialize)]
pub struct PreviewLine {
    pub text: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Serialize)]
pub struct PreviewPage {
    pub number: usize,
    pub has_number: bool,
    pub lines: Vec<PreviewLine>,
}

#[derive(Debug, Serialize)]
pub struct PreviewPagesResult {
    pub pages: Vec<PreviewPage>,
    pub paper_w: f64,
    pub paper_h: f64,
}

/// Run the shared pipeline steps: parse → layout → paginate.
fn run_pipeline(
    content_json: &str,
) -> Result<(paginate::PaginationResult, Vec<String>), AppError> {
    let doc = parse::parse_screenplay(content_json)?;
    let out = layout::build(&doc);
    let mut warnings = out.warnings.clone();
    let result = paginate::paginate(&out.lines);
    // Propagate any parse warnings
    let _ = &mut warnings;
    Ok((result, warnings))
}

/// Export the current screenplay to a PDF file.
/// Writes atomically (temp file + rename) and only reports success
/// after the rename completes.
#[tauri::command]
pub async fn export_pdf(
    request: ExportPdfRequest,
    state: State<'_, AppState>,
) -> Result<ExportPdfResult, AppError> {
    let start = std::time::Instant::now();

    // Validate UUIDs (project must be open for the page-count update)
    let project_id = Uuid::parse_str(&request.project_id)
        .map_err(|_| AppError::Validation("invalid project_id UUID".into()))?;
    let doc_id = Uuid::parse_str(&request.doc_id)
        .map_err(|_| AppError::Validation("invalid doc_id UUID".into()))?;

    let (result, warnings) = run_pipeline(&request.content_json)?;

    let title_data = TitlePageData {
        title: request.title.clone(),
        written_by: request.written_by.clone(),
        author: request.author.clone(),
        contact: request.contact.clone(),
        draft_date: request.draft_date.clone(),
    };
    let title = title_page::render(&title_data);

    let total_pages = result.pages.len() + usize::from(title.is_some());

    let bytes = render::render_document(&result.pages, title.as_ref())?;

    // Atomic write: temp file in the same directory, fsync, rename
    let out_path = Path::new(&request.output_path);
    let parent = out_path
        .parent()
        .ok_or_else(|| AppError::Validation("output path has no parent dir".into()))?;

    let tmp_name = format!(
        ".{}.tmp-{}",
        out_path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("export.pdf"),
        Uuid::new_v4()
    );
    let tmp_path = parent.join(tmp_name);

    {
        let mut f = std::fs::File::create(&tmp_path)?;
        f.write_all(&bytes)?;
        f.sync_all()?;
    }

    std::fs::rename(&tmp_path, out_path).map_err(|e| {
        // Clean up the temp file on failure
        let _ = std::fs::remove_file(&tmp_path);
        AppError::Io(format!("failed to move exported PDF into place: {e}"))
    })?;

    // Update the document's page count in the database (best-effort)
    let pool = state.get_project_pool(project_id).await?;
    crate::infrastructure::project_db::save_document_content(
        &pool,
        &doc_id,
        &request.content_json,
        0, // word count unchanged here — the editor owns it
        total_pages as u32,
    )
    .await
    .ok(); // best-effort: export must not fail because of this

    Ok(ExportPdfResult {
        pages: total_pages,
        output_path: request.output_path.clone(),
        duration_ms: start.elapsed().as_millis() as u64,
        warnings,
    })
}

/// Count pages without rendering (for the live stats badge).
#[tauri::command]
pub async fn count_pages(
    request: CountPagesRequest,
) -> Result<CountPagesResult, AppError> {
    let (result, _) = run_pipeline(&request.content_json)?;
    Ok(CountPagesResult {
        pages: result.pages.len(),
    })
}

/// Preview data for the print-preview panel.
#[tauri::command]
pub async fn preview_pages(
    request: PreviewPagesRequest,
) -> Result<PreviewPagesResult, AppError> {
    let (result, _) = run_pipeline(&request.content_json)?;

    let pages = result
        .pages
        .iter()
        .map(|p| PreviewPage {
            number: p.number,
            has_number: p.has_number,
            lines: p
                .lines
                .iter()
                .map(|l| PreviewLine {
                    text: l.text.clone(),
                    x: l.x,
                    y: l.y,
                })
                .collect(),
        })
        .collect();

    Ok(PreviewPagesResult {
        pages,
        paper_w: crate::infrastructure::pdf::geometry::PageGeometry::PAPER_W,
        paper_h: crate::infrastructure::pdf::geometry::PageGeometry::PAPER_H,
    })
}
