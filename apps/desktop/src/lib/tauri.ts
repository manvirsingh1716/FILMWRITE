/**
 * Typed Tauri IPC wrapper.
 *
 * All communication between the React UI and the Rust backend goes through
 * this module. Never call `invoke()` directly from components or stores.
 *
 * Each exported function:
 * - Has explicit TypeScript types for request and response.
 * - Validates the response with Zod before returning.
 * - Maps Tauri IPC errors to `AppError` where possible.
 */

import { invoke } from '@tauri-apps/api/core'
import {
  type PingRequest,
  type PingResponse,
  PingResponseSchema,
  AppErrorSchema,
  type AppError,
  type CreateProjectRequest,
  type OpenProjectRequest,
  type CloseProjectRequest,
  type RemoveFromRecentRequest,
  type ProjectMetadata,
  type RecentProject,
  ProjectMetadataSchema,
  RecentProjectSchema,
  type CreateDocumentRequest,
  type ListDocumentsRequest,
  type RenameDocumentRequest,
  type DeleteDocumentRequest,
  type DocumentMetadata,
  DocumentMetadataSchema,
  type SaveDocumentRequest,
  type LoadDocumentRequest,
  type DocumentContent,
  DocumentContentSchema,
  type ExportPdfRequest,
  type ExportPdfResult,
  type CountPagesRequest,
  type CountPagesResult,
  type PreviewPagesRequest,
  type PreviewPagesResult,
  ExportPdfResultSchema,
  CountPagesResultSchema,
  PreviewPagesResultSchema,
  type ImportFountainFileRequest,
  type ImportResult,
  type ExportFountainFileRequest,
  type ExportFileResult,
  type BackupResult,
  ImportResultSchema,
  ExportFileResultSchema,
  BackupResultSchema,
} from '@framewright/shared-contracts'

/**
 * Wraps a raw Tauri `invoke` error into a typed `AppError`.
 * If the error matches the `AppErrorSchema` shape, it is returned directly.
 * Otherwise, it is wrapped as an `Internal` error.
 */
function toAppError(raw: unknown): AppError {
  const parsed = AppErrorSchema.safeParse(raw)
  if (parsed.success) {
    return parsed.data
  }
  return {
    code: 'Internal',
    message: raw instanceof Error ? raw.message : String(raw),
  }
}

/**
 * Ping the Rust backend to confirm IPC is working.
 * Used on app startup to verify the backend is reachable.
 *
 * @throws {AppError} if the command fails
 */
export async function ping(request: PingRequest): Promise<PingResponse> {
  try {
    const raw = await invoke<unknown>('ping', { request })
    return PingResponseSchema.parse(raw)
  } catch (err) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw toAppError(err)
  }
}

// Project commands

/**
 * Create a new project at the specified path.
 *
 * @throws {AppError} if the command fails
 */
export async function createProject(request: CreateProjectRequest): Promise<ProjectMetadata> {
  const raw = await invoke<unknown>('create_project', { request })
  return ProjectMetadataSchema.parse(raw)
}

/**
 * Open an existing project by path.
 *
 * @throws {AppError} if the command fails
 */
export async function openProject(request: OpenProjectRequest): Promise<ProjectMetadata> {
  const raw = await invoke<unknown>('open_project', { request })
  return ProjectMetadataSchema.parse(raw)
}

/**
 * Close the currently open project.
 *
 * @throws {AppError} if the command fails
 */
export async function closeProject(request: CloseProjectRequest): Promise<void> {
  await invoke<undefined>('close_project', { request })
}

/**
 * List recently opened projects.
 *
 * @throws {AppError} if the command fails
 */
export async function listRecentProjects(): Promise<RecentProject[]> {
  const raw = await invoke<unknown>('list_recent_projects')
  return RecentProjectSchema.array().parse(raw)
}

/**
 * Remove a project from the recents list.
 *
 * @throws {AppError} if the command fails
 */
export async function removeFromRecent(request: RemoveFromRecentRequest): Promise<void> {
  await invoke<undefined>('remove_from_recent', { request })
}

// Document commands

/**
 * Create a new document within a project.
 *
 * @throws {AppError} if the command fails
 */
export async function createDocument(request: CreateDocumentRequest): Promise<DocumentMetadata> {
  const raw = await invoke<unknown>('create_document', { request })
  return DocumentMetadataSchema.parse(raw)
}

/**
 * List all documents belonging to a project.
 *
 * @throws {AppError} if the command fails
 */
export async function listDocuments(request: ListDocumentsRequest): Promise<DocumentMetadata[]> {
  const raw = await invoke<unknown>('list_documents', { request })
  return DocumentMetadataSchema.array().parse(raw)
}

/**
 * Rename an existing document.
 *
 * @throws {AppError} if the command fails
 */
export async function renameDocument(request: RenameDocumentRequest): Promise<DocumentMetadata> {
  const raw = await invoke<unknown>('rename_document', { request })
  return DocumentMetadataSchema.parse(raw)
}

/**
 * Delete a document from a project.
 *
 * @throws {AppError} if the command fails
 */
export async function deleteDocument(request: DeleteDocumentRequest): Promise<void> {
  await invoke<undefined>('delete_document', { request })
}

/**
 * Save document content to the backend.
 *
 * @throws {AppError} if the command fails
 */
export async function saveDocument(request: SaveDocumentRequest): Promise<void> {
  await invoke<undefined>('save_document', { request })
}

/**
 * Load document content from the backend.
 *
 * @throws {AppError} if the command fails
 */
export async function loadDocument(request: LoadDocumentRequest): Promise<DocumentContent> {
  const raw = await invoke<unknown>('load_document', { request })
  return DocumentContentSchema.parse(raw)
}

// ─── PDF export ──────────────────────────────────────────────────────────────

export async function exportPdf(request: ExportPdfRequest): Promise<ExportPdfResult> {
  const raw = await invoke<unknown>('export_pdf', { request })
  return ExportPdfResultSchema.parse(raw)
}

export async function countPages(request: CountPagesRequest): Promise<CountPagesResult> {
  const raw = await invoke<unknown>('count_pages', { request })
  return CountPagesResultSchema.parse(raw)
}

export async function previewPages(request: PreviewPagesRequest): Promise<PreviewPagesResult> {
  const raw = await invoke<unknown>('preview_pages', { request })
  return PreviewPagesResultSchema.parse(raw)
}

// ─── Interchange (Fountain / plain text / backup) ───────────────────────────

export async function importFountainFile(
  request: ImportFountainFileRequest,
): Promise<ImportResult> {
  const raw = await invoke<unknown>('import_fountain_file', { request })
  return ImportResultSchema.parse(raw)
}

export async function importTextFile(request: ImportFountainFileRequest): Promise<ImportResult> {
  const raw = await invoke<unknown>('import_text_file', { request })
  return ImportResultSchema.parse(raw)
}

export async function exportFountainFile(
  request: ExportFountainFileRequest,
): Promise<ExportFileResult> {
  const raw = await invoke<unknown>('export_fountain_file', { request })
  return ExportFileResultSchema.parse(raw)
}

export async function exportTextFile(
  request: ExportFountainFileRequest,
): Promise<ExportFileResult> {
  const raw = await invoke<unknown>('export_text_file', { request })
  return ExportFileResultSchema.parse(raw)
}

export async function backupProject(
  projectId: string,
  destinationDir: string,
): Promise<BackupResult> {
  const raw = await invoke<unknown>('backup_project', {
    request: { project_id: projectId, destination_dir: destinationDir },
  })
  return BackupResultSchema.parse(raw)
}

export async function exportProjectArchive(
  projectId: string,
  outputPath: string,
): Promise<ExportFileResult> {
  const raw = await invoke<unknown>('export_project_archive', {
    request: { project_id: projectId, output_path: outputPath },
  })
  return ExportFileResultSchema.parse(raw)
}
