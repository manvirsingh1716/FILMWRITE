//! App-level SQLite database — stores the recent-projects list.
//!
//! This database is NOT inside a project folder. It lives in the Tauri
//! app data directory and persists across all projects and sessions.

use crate::domain::project::RecentProject;
use crate::error::AppError;
use sqlx::{Row, SqlitePool};
use time::OffsetDateTime;
use uuid::Uuid;

const MAX_RECENT_PROJECTS: i64 = 20;

/// Open (or create) the app-level database and run all pending migrations.
///
/// `db_path` should be the absolute path to `app.sqlite`.
pub async fn open_app_db(db_path: &str) -> Result<SqlitePool, AppError> {
    let url = format!("sqlite://{}?mode=rwc", db_path);
    let pool = SqlitePool::connect(&url).await?;

    sqlx::query("PRAGMA journal_mode = WAL;")
        .execute(&pool)
        .await?;
    sqlx::query("PRAGMA foreign_keys = ON;")
        .execute(&pool)
        .await?;

    sqlx::migrate!("./migrations/app")
        .run(&pool)
        .await
        .map_err(|e| AppError::Database(format!("app db migration failed: {e}")))?;

    Ok(pool)
}

/// Upsert a project into the recent list and prune old entries.
pub async fn upsert_recent_project(
    pool: &SqlitePool,
    project: &RecentProject,
) -> Result<(), AppError> {
    let id = project.id.to_string();
    let last_opened = project
        .last_opened_at
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| AppError::Serialization(e.to_string()))?;

    sqlx::query(
        "INSERT INTO recent_projects (id, name, path, last_opened_at, schema_version)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE SET
             id = excluded.id,
             name = excluded.name,
             last_opened_at = excluded.last_opened_at,
             schema_version = excluded.schema_version",
    )
    .bind(&id)
    .bind(&project.name)
    .bind(&project.path)
    .bind(&last_opened)
    .bind(project.schema_version as i64)
    .execute(pool)
    .await?;

    prune_recent_projects(pool, MAX_RECENT_PROJECTS).await?;

    Ok(())
}

/// List all recent projects, most recently opened first.
pub async fn list_recent_projects(pool: &SqlitePool) -> Result<Vec<RecentProject>, AppError> {
    let rows = sqlx::query(
        "SELECT id, name, path, last_opened_at, schema_version
         FROM recent_projects
         ORDER BY last_opened_at DESC",
    )
    .fetch_all(pool)
    .await?;

    rows.into_iter()
        .map(|row| {
            let id_str: String = row.try_get("id")?;
            let id = Uuid::parse_str(&id_str)
                .map_err(|e| sqlx::Error::Decode(format!("invalid uuid: {e}").into()))?;

            let last_opened_str: String = row.try_get("last_opened_at")?;
            let last_opened_at = OffsetDateTime::parse(
                &last_opened_str,
                &time::format_description::well_known::Rfc3339,
            )
            .map_err(|e| sqlx::Error::Decode(format!("invalid timestamp: {e}").into()))?;

            let schema_version: i64 = row.try_get("schema_version")?;

            Ok(RecentProject {
                id,
                name: row.try_get("name")?,
                path: row.try_get("path")?,
                last_opened_at,
                schema_version: schema_version as u32,
            })
        })
        .collect::<Result<Vec<_>, sqlx::Error>>()
        .map_err(AppError::from)
}

/// Delete rows beyond `limit`, keeping the most recently opened.
pub async fn prune_recent_projects(pool: &SqlitePool, limit: i64) -> Result<(), AppError> {
    sqlx::query(
        "DELETE FROM recent_projects
         WHERE id NOT IN (
             SELECT id FROM recent_projects
             ORDER BY last_opened_at DESC
             LIMIT ?
         )",
    )
    .bind(limit)
    .execute(pool)
    .await?;

    Ok(())
}

/// Remove a project from the recent list by path.
pub async fn remove_recent_project(pool: &SqlitePool, path: &str) -> Result<(), AppError> {
    sqlx::query("DELETE FROM recent_projects WHERE path = ?")
        .bind(path)
        .execute(pool)
        .await?;
    Ok(())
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
        sqlx::migrate!("./migrations/app")
            .run(&pool)
            .await
            .unwrap();
        pool
    }

    fn make_recent(path: &str) -> RecentProject {
        RecentProject {
            id: Uuid::new_v4(),
            name: "Test Project".into(),
            path: path.to_string(),
            last_opened_at: OffsetDateTime::now_utc(),
            schema_version: 1,
        }
    }

    #[tokio::test]
    async fn upsert_adds_to_recent_list() {
        let pool = test_pool().await;
        let p = make_recent("/home/user/projects/test");
        upsert_recent_project(&pool, &p).await.unwrap();
        let list = list_recent_projects(&pool).await.unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].path, "/home/user/projects/test");
    }

    #[tokio::test]
    async fn upsert_same_path_updates_not_duplicates() {
        let pool = test_pool().await;
        let p1 = make_recent("/home/user/projects/test");
        let p2 = make_recent("/home/user/projects/test"); // same path, new id
        upsert_recent_project(&pool, &p1).await.unwrap();
        upsert_recent_project(&pool, &p2).await.unwrap();
        let list = list_recent_projects(&pool).await.unwrap();
        assert_eq!(list.len(), 1, "same path should not create duplicate");
    }

    #[tokio::test]
    async fn remove_recent_project_works() {
        let pool = test_pool().await;
        let p = make_recent("/home/user/projects/test");
        upsert_recent_project(&pool, &p).await.unwrap();
        remove_recent_project(&pool, "/home/user/projects/test")
            .await
            .unwrap();
        let list = list_recent_projects(&pool).await.unwrap();
        assert!(list.is_empty());
    }

    #[tokio::test]
    async fn list_pruned_to_max_20() {
        let pool = test_pool().await;
        for i in 0..25u32 {
            let mut p = make_recent(&format!("/home/user/projects/test-{i}"));
            p.last_opened_at =
                OffsetDateTime::now_utc() + time::Duration::seconds(i as i64);
            upsert_recent_project(&pool, &p).await.unwrap();
        }
        let list = list_recent_projects(&pool).await.unwrap();
        assert!(
            list.len() <= 20,
            "should be pruned to max 20, got {}",
            list.len()
        );
    }
}
