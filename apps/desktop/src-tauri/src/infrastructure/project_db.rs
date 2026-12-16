//! Per-project SQLite database — owns document metadata and project settings.
//!
//! Each FRAMEWRIGHT project has its own `project.sqlite` file inside the
//! project directory. This module handles opening it, running migrations,
//! and all document CRUD operations.

use crate::domain::document::Document;
use crate::error::AppError;
use sqlx::{Row, SqlitePool};
use time::OffsetDateTime;
use uuid::Uuid;

/// Open (or create) a project SQLite database and run all pending migrations.
///
/// `db_path` is the absolute path to `project.sqlite`.
pub async fn open_project_db(db_path: &str) -> Result<SqlitePool, AppError> {
    use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
    use std::str::FromStr;

    let opts = SqliteConnectOptions::from_str(db_path)
        .map_err(|e| AppError::Database(format!("invalid db path: {e}")))?
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .foreign_keys(true)
        .busy_timeout(std::time::Duration::from_secs(10));

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await?;

    sqlx::migrate!("./migrations/project")
        .run(&pool)
        .await
        .map_err(|e| AppError::Database(format!("project db migration failed: {e}")))?;

    Ok(pool)
}

/// Initialize project metadata key-value pairs at creation time.
pub async fn init_project_meta(
    pool: &SqlitePool,
    project_id: &Uuid,
    name: &str,
    schema_version: u32,
    created_at: &OffsetDateTime,
) -> Result<(), AppError> {
    let id_str = project_id.to_string();
    let created_str = created_at
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| AppError::Serialization(e.to_string()))?;
    let version_str = schema_version.to_string();

    for (key, value) in [
        ("id", id_str.as_str()),
        ("name", name),
        ("schema_version", version_str.as_str()),
        ("created_at", created_str.as_str()),
    ] {
        sqlx::query("INSERT OR IGNORE INTO project_meta (key, value) VALUES (?, ?)")
            .bind(key)
            .bind(value)
            .execute(pool)
            .await?;
    }
    Ok(())
}

/// Read a project metadata value by key.
pub async fn get_project_meta(pool: &SqlitePool, key: &str) -> Result<Option<String>, AppError> {
    let row = sqlx::query("SELECT value FROM project_meta WHERE key = ?")
        .bind(key)
        .fetch_optional(pool)
        .await?;
    Ok(row.map(|r| r.try_get::<String, _>("value").unwrap_or_default()))
}

/// Insert a new document record.
pub async fn create_document(pool: &SqlitePool, doc: &Document) -> Result<(), AppError> {
    let id = doc.id.to_string();
    let project_id = doc.project_id.to_string();
    let created = doc
        .created_at
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| AppError::Serialization(e.to_string()))?;
    let updated = doc
        .updated_at
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| AppError::Serialization(e.to_string()))?;

    sqlx::query(
        "INSERT INTO documents (id, project_id, name, created_at, updated_at, word_count, page_count)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&project_id)
    .bind(&doc.name)
    .bind(&created)
    .bind(&updated)
    .bind(doc.word_count as i64)
    .bind(doc.page_count as i64)
    .execute(pool)
    .await?;
    Ok(())
}

/// List all documents in a project, most recently updated first.
pub async fn list_documents(
    pool: &SqlitePool,
    project_id: &Uuid,
) -> Result<Vec<Document>, AppError> {
    let project_id_str = project_id.to_string();
    let rows = sqlx::query(
        "SELECT id, project_id, name, created_at, updated_at, word_count, page_count
         FROM documents WHERE project_id = ? ORDER BY updated_at DESC",
    )
    .bind(&project_id_str)
    .fetch_all(pool)
    .await?;

    rows.into_iter()
        .map(|row| row_to_document(&row))
        .collect()
}

/// Rename a document. Returns the updated document.
pub async fn rename_document(
    pool: &SqlitePool,
    doc_id: &Uuid,
    new_name: &str,
) -> Result<Document, AppError> {
    let doc_id_str = doc_id.to_string();
    let updated_at = OffsetDateTime::now_utc()
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| AppError::Serialization(e.to_string()))?;

    sqlx::query("UPDATE documents SET name = ?, updated_at = ? WHERE id = ?")
        .bind(new_name)
        .bind(&updated_at)
        .bind(&doc_id_str)
        .execute(pool)
        .await?;

    get_document(pool, doc_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("document {doc_id}")))
}

/// Get a single document by ID.
pub async fn get_document(
    pool: &SqlitePool,
    doc_id: &Uuid,
) -> Result<Option<Document>, AppError> {
    let doc_id_str = doc_id.to_string();
    let row = sqlx::query(
        "SELECT id, project_id, name, created_at, updated_at, word_count, page_count
         FROM documents WHERE id = ?",
    )
    .bind(&doc_id_str)
    .fetch_optional(pool)
    .await?;

    row.map(|r| row_to_document(&r)).transpose()
}

/// Delete a document by ID.
pub async fn delete_document(pool: &SqlitePool, doc_id: &Uuid) -> Result<(), AppError> {
    let doc_id_str = doc_id.to_string();
    sqlx::query("DELETE FROM documents WHERE id = ?")
        .bind(&doc_id_str)
        .execute(pool)
        .await?;
    Ok(())
}

/// Save (upsert) the serialized screenplay content for a document.
pub async fn save_document_content(
    pool: &SqlitePool,
    doc_id: &Uuid,
    content_json: &str,
    word_count: u32,
    page_count: u32,
) -> Result<(), AppError> {
    let doc_id_str = doc_id.to_string();
    let updated_at = OffsetDateTime::now_utc()
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| AppError::Serialization(e.to_string()))?;

    sqlx::query(
        "UPDATE documents SET content = ?, word_count = ?, page_count = ?, updated_at = ? WHERE id = ?",
    )
    .bind(content_json)
    .bind(word_count as i64)
    .bind(page_count as i64)
    .bind(&updated_at)
    .bind(&doc_id_str)
    .execute(pool)
    .await?;

    Ok(())
}

/// Load the serialized screenplay content for a document.
/// Returns `None` if the document does not exist.
pub async fn get_document_content(
    pool: &SqlitePool,
    doc_id: &Uuid,
) -> Result<Option<(Option<String>, u32)>, AppError> {
    let doc_id_str = doc_id.to_string();
    let row = sqlx::query(
        "SELECT content, schema_version FROM documents WHERE id = ?",
    )
    .bind(&doc_id_str)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(|r| {
        use sqlx::Row;
        let content: Option<String> = r.try_get("content").ok().flatten();
        let schema_version: i64 = r.try_get("schema_version").unwrap_or(1);
        (content, schema_version as u32)
    }))
}

fn row_to_document(row: &sqlx::sqlite::SqliteRow) -> Result<Document, AppError> {
    let id_str: String = row.try_get("id")?;
    let project_id_str: String = row.try_get("project_id")?;
    let created_str: String = row.try_get("created_at")?;
    let updated_str: String = row.try_get("updated_at")?;

    let id = Uuid::parse_str(&id_str)
        .map_err(|e| AppError::Database(format!("invalid doc id: {e}")))?;
    let project_id = Uuid::parse_str(&project_id_str)
        .map_err(|e| AppError::Database(format!("invalid project_id: {e}")))?;
    let created_at = OffsetDateTime::parse(
        &created_str,
        &time::format_description::well_known::Rfc3339,
    )
    .map_err(|e| AppError::Database(format!("invalid created_at: {e}")))?;
    let updated_at = OffsetDateTime::parse(
        &updated_str,
        &time::format_description::well_known::Rfc3339,
    )
    .map_err(|e| AppError::Database(format!("invalid updated_at: {e}")))?;

    Ok(Document {
        id,
        project_id,
        name: row.try_get("name")?,
        created_at,
        updated_at,
        word_count: row.try_get::<i64, _>("word_count")? as u32,
        page_count: row.try_get::<i64, _>("page_count")? as u32,
    })
}

// ─── Title page CRUD ─────────────────────────────────────────────────────────

use crate::infrastructure::fountain::TitlePageAst;

/// Upsert the title page fields for a document.
pub async fn save_title_page(
    pool: &SqlitePool,
    doc_id: &Uuid,
    data: &TitlePageAst,
) -> Result<(), AppError> {
    let id = doc_id.to_string();
    let now = OffsetDateTime::now_utc()
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| AppError::Serialization(e.to_string()))?;
    sqlx::query(
        "INSERT INTO title_page (doc_id, title, credit, author, source, draft_date, contact, notes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(doc_id) DO UPDATE SET
             title      = excluded.title,
             credit     = excluded.credit,
             author     = excluded.author,
             source     = excluded.source,
             draft_date = excluded.draft_date,
             contact    = excluded.contact,
             notes      = excluded.notes,
             updated_at = excluded.updated_at",
    )
    .bind(&id)
    .bind(&data.title)
    .bind(&data.credit)
    .bind(&data.author)
    .bind(&data.source)
    .bind(&data.draft_date)
    .bind(&data.contact)
    .bind(&data.notes)
    .bind(&now)
    .execute(pool)
    .await?;
    Ok(())
}

/// Load title page fields for a document. Returns default fields if not found.
pub async fn load_title_page(pool: &SqlitePool, doc_id: &Uuid) -> Result<TitlePageAst, AppError> {
    let id = doc_id.to_string();
    let row = sqlx::query("SELECT title, credit, author, source, draft_date, contact, notes FROM title_page WHERE doc_id = ?")
        .bind(&id)
        .fetch_optional(pool)
        .await?;
    Ok(match row {
        Some(r) => {
            use sqlx::Row;
            TitlePageAst {
                title:      r.try_get("title").unwrap_or_default(),
                credit:     r.try_get("credit").unwrap_or_default(),
                author:     r.try_get("author").unwrap_or_default(),
                source:     r.try_get("source").unwrap_or_default(),
                draft_date: r.try_get("draft_date").unwrap_or_default(),
                contact:    r.try_get("contact").unwrap_or_default(),
                notes:      r.try_get("notes").unwrap_or_default(),
            }
        }
        None => TitlePageAst::default(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn test_pool() -> SqlitePool {
        let pool = SqlitePool::connect("sqlite::memory:").await.unwrap();
        sqlx::query("PRAGMA journal_mode = WAL;")
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query("PRAGMA foreign_keys = ON;")
            .execute(&pool)
            .await
            .unwrap();
        sqlx::migrate!("./migrations/project")
            .run(&pool)
            .await
            .unwrap();
        pool
    }

    fn make_doc(project_id: Uuid) -> Document {
        let now = OffsetDateTime::now_utc();
        Document {
            id: Uuid::new_v4(),
            project_id,
            name: "My Screenplay".into(),
            created_at: now,
            updated_at: now,
            word_count: 0,
            page_count: 0,
        }
    }

    #[tokio::test]
    async fn create_and_list_document() {
        let pool = test_pool().await;
        let project_id = Uuid::new_v4();
        let doc = make_doc(project_id);
        create_document(&pool, &doc).await.unwrap();
        let list = list_documents(&pool, &project_id).await.unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "My Screenplay");
    }

    #[tokio::test]
    async fn rename_document_updates_name_and_updated_at() {
        let pool = test_pool().await;
        let project_id = Uuid::new_v4();
        let doc = make_doc(project_id);
        let original_updated = doc.updated_at;
        create_document(&pool, &doc).await.unwrap();
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        let renamed = rename_document(&pool, &doc.id, "Renamed Screenplay")
            .await
            .unwrap();
        assert_eq!(renamed.name, "Renamed Screenplay");
        assert!(renamed.updated_at >= original_updated);
    }

    #[tokio::test]
    async fn delete_document_removes_it() {
        let pool = test_pool().await;
        let project_id = Uuid::new_v4();
        let doc = make_doc(project_id);
        create_document(&pool, &doc).await.unwrap();
        delete_document(&pool, &doc.id).await.unwrap();
        let list = list_documents(&pool, &project_id).await.unwrap();
        assert!(list.is_empty());
    }

    #[tokio::test]
    async fn document_id_is_stable_across_rename() {
        let pool = test_pool().await;
        let project_id = Uuid::new_v4();
        let doc = make_doc(project_id);
        let original_id = doc.id;
        create_document(&pool, &doc).await.unwrap();
        let renamed = rename_document(&pool, &doc.id, "New Name").await.unwrap();
        assert_eq!(renamed.id, original_id, "document ID must not change on rename");
    }
}

