/**
 * Vault-data endpoints: index status, tree, notes, files, backlinks, tags,
 * search, graph, and the write operations the explorer and editor call.
 * @module dsh-obsidian-vault/client/api-vault
 */
import {
  API_BASE,
  type BacklinkDto, type FileDto, type GraphDto, type NoteDto,
  type SearchHitDto, type StatusDto, type TagCountDto, type TreeNodeDto,
} from '../protocol.ts'
import { request } from './api-core.ts'
import type { PurStudioDocument } from '../pur-kernel/index.ts'

/** Read index status. */
export function fetchStatus(): Promise<StatusDto> {
  return request<StatusDto>('status')
}

/** Read the explorer tree. */
export async function fetchTree(): Promise<readonly TreeNodeDto[]> {
  return (await request<{ nodes: readonly TreeNodeDto[] }>('tree')).nodes
}

/** Read one note. */
export function fetchNote(path: string): Promise<NoteDto> {
  return request<NoteDto>(`note?path=${encodeURIComponent(path)}`)
}

/** One local recovery snapshot. */
export interface HistoryEntryDto {
  readonly id: string
  readonly savedAt: number
  readonly size: number
}

/**
 * List the recovery snapshots for one note.
 * @param path - vault-relative note path.
 */
export async function fetchHistory(path: string): Promise<readonly HistoryEntryDto[]> {
  return (await request<{ items: readonly HistoryEntryDto[] }>(`history?path=${encodeURIComponent(path)}`)).items
}

/**
 * Read one recovery snapshot.
 * @param path - vault-relative note path.
 * @param id - snapshot id.
 */
export async function fetchHistorySnapshot(path: string, id: string): Promise<string> {
  return (await request<{ content: string }>(`history?path=${encodeURIComponent(path)}&id=${encodeURIComponent(id)}`)).content
}

/**
 * Restore one snapshot as the note's current body.
 * @param path - vault-relative note path.
 * @param id - snapshot id.
 * @returns the fresh modification time.
 */
export async function restoreHistory(path: string, id: string): Promise<number> {
  const body = await request<{ mtime: number }>('history', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path, id }),
  })
  return body.mtime
}

/**
 * Read one vault file for the file viewer.
 * @param path - vault-relative path.
 */
export function fetchFile(path: string): Promise<FileDto> {
  return request<FileDto>(`file?path=${encodeURIComponent(path)}`)
}

/**
 * URL that streams one attachment.
 * @param path - vault-relative path.
 * @param download - ask the browser to save instead of display.
 */
export function assetUrl(path: string, download = false): string {
  const query = `path=${encodeURIComponent(path)}`
  return `${API_BASE}/asset?${download ? `${query}&download=1` : query}`
}

/**
 * Store one pasted image inside the vault.
 * @param name - original file name; the Host derives the stem from it.
 * @param dataUrl - the image as a base64 data URL.
 * @param folder - vault-relative folder; defaults to the Host's attachment folder.
 * @returns the vault-relative path the image was written to.
 */
export async function writeAsset(name: string, dataUrl: string, folder?: string): Promise<string> {
  const dto = await request<{ path: string }>('asset/write', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, data: dataUrl, ...(folder === undefined ? {} : { folder }) }),
  })
  return dto.path
}

/** Read the notes linking to one path. */
export async function fetchBacklinks(path: string): Promise<readonly BacklinkDto[]> {
  return (await request<{ items: readonly BacklinkDto[] }>(`backlinks?path=${encodeURIComponent(path)}`)).items
}

/**
 * Read the notes that mention one note without linking to it.
 * A Host that predates this route answers 404; the panel then shows nothing.
 */
export async function fetchUnlinked(path: string): Promise<readonly BacklinkDto[]> {
  try {
    return (await request<{ items: readonly BacklinkDto[] }>(`unlinked?path=${encodeURIComponent(path)}`)).items
  } catch {
    return []
  }
}

/** Read tag counts. */
export async function fetchTags(): Promise<readonly TagCountDto[]> {
  return (await request<{ items: readonly TagCountDto[] }>('tags')).items
}

/** Result of a dry-run tag rename. */
export interface TagRenamePreview {
  readonly files: number
  readonly matches: number
  readonly changes: readonly { readonly path: string; readonly count: number }[]
}

/** Result of executing a tag rename. */
export interface TagRenameResult {
  readonly files: number
  readonly matches: number
  readonly failures: readonly { readonly path: string; readonly error: string }[]
}

/**
 * Preview a tag rename across the vault.
 * @param from - existing tag.
 * @param to - replacement tag.
 * @returns affected file/match counts.
 */
export async function previewTagRename(from: string, to: string): Promise<TagRenamePreview> {
  return request<TagRenamePreview>('tags/rename', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from, to, dryRun: true }),
  })
}

/**
 * Rename or merge a tag across the vault.
 * @param from - existing tag.
 * @param to - replacement tag.
 * @returns how many files and tags changed, plus save failures.
 */
export async function renameTag(from: string, to: string): Promise<TagRenameResult> {
  return request<TagRenameResult>('tags/rename', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from, to }),
  })
}

/** Search titles, aliases, tags, paths, and content. */
export async function fetchSearch(query: string): Promise<readonly SearchHitDto[]> {
  return (await request<{ items: readonly SearchHitDto[] }>(`search?q=${encodeURIComponent(query)}`)).items
}

/** Graph request filter: query text, tag, and which synthetic node kinds appear. */
export interface GraphFilterRequest {
  readonly query?: string
  readonly tag?: string
  readonly includeUnresolved?: boolean
  readonly includeAttachments?: boolean
  readonly includeTags?: boolean
}

/** Read a local or global graph, optionally filtered. */
export function fetchGraph(
  center: string | undefined,
  depth: number,
  filter: GraphFilterRequest = {},
): Promise<GraphDto> {
  const params = new URLSearchParams({ depth: String(depth) })
  if (center !== undefined) params.set('center', center)
  if (filter.query !== undefined && filter.query.trim().length > 0) params.set('q', filter.query.trim())
  if (filter.tag !== undefined && filter.tag.length > 0) params.set('tag', filter.tag)
  params.set('unresolved', filter.includeUnresolved === false ? '0' : '1')
  params.set('attachments', filter.includeAttachments === false ? '0' : '1')
  params.set('tags', filter.includeTags === true ? '1' : '0')
  return request<GraphDto>(`graph?${params.toString()}`)
}

/**
 * Create an empty note.
 * @param path - vault-relative path ending in `.md`.
 */
export async function createNote(path: string): Promise<boolean> {
  const result = await request<{ ok: boolean }>('create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path }),
  })
  return result.ok
}

/**
 * Replace one note's text.
 * @param path - vault-relative path.
 * @param content - complete new file text.
 * @param baseMtime - modification time the editor read; a mismatch rejects with 409.
 * @returns the fresh modification time.
 */
export async function saveNote(path: string, content: string, baseMtime?: number): Promise<number> {
  const body = await request<{ mtime: number }>('note', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(baseMtime === undefined ? { path, content } : { path, content, baseMtime }),
  })
  return body.mtime
}

/**
 * Rename one note or folder.
 * @param path - vault-relative path.
 * @param name - new file name (no separators).
 */
export async function renameEntry(path: string, name: string): Promise<void> {
  await request('rename', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path, name }),
  })
}

/**
 * Delete one note or folder.
 * @param path - vault-relative path.
 */
export async function deleteEntry(path: string): Promise<void> {
  await request('delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path }),
  })
}

/**
 * Create a folder.
 * @param path - vault-relative folder path.
 */
export async function createFolder(path: string): Promise<void> {
  await request('mkdir', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path }),
  })
}

/**
 * Move one note or folder, rewriting links that pointed at it.
 * @param path - current vault-relative path.
 * @param to - destination vault-relative path.
 */
export async function moveEntry(path: string, to: string): Promise<{ moved: string; rewritten: Array<{ path: string; count: number }> }> {
  return request<{ moved: string; rewritten: Array<{ path: string; count: number }> }>('move', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path, to }),
  })
}

/** 上报「打开笔记」事件到 Host 侧本地日志（fire-and-forget，brain 侧采集）。 */
export async function noteOpen(path: string): Promise<void> {
  try {
    await request('note-open', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path }),
    })
  } catch {
    // 打开上报失败不阻断
  }
}
/**
 * Store one pasted or dropped image as a vault attachment under `附件/`, in
 * the owning canvas' folder when one is named.
 * @param name - the source file name, used for the extension.
 * @param dataUrl - base64 data URL of the bytes.
 * @param canvas - owning canvas name or `.PurStudio` path; omitted falls back to the `附件/` root.
 * @returns the vault-relative path the canvas should reference.
 */
export async function storeImage(name: string, dataUrl: string, canvas?: string): Promise<string> {
  const result = await request<{ id: string; ref: string }>('pur/store-image', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, dataUrl, ...(canvas === undefined || canvas === '' ? {} : { canvas }) }),
  })
  return result.ref
}
/** Result of one image externalization pass. */
export interface ExternalizeResultDto {
  readonly replaced: number
  readonly before: number
  readonly after: number
  readonly backup: string
  /** Inline image fields moved into `附件/`. */
  readonly inline: number
  /** Legacy `pur-asset:` fields moved into `附件/`. */
  readonly assets: number
  /** References whose bytes could not be found or stored. */
  readonly unresolved: number
}

/**
 * Move a canvas' inline images and legacy `pur-asset:` references into `附件/`.
 * @param path - vault-relative `.PurStudio` path.
 * @returns how many images moved and the document size on both sides.
 */
export function externalizeCanvas(path: string): Promise<ExternalizeResultDto> {
  return request<ExternalizeResultDto>('pur/externalize', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path }),
  })
}
/**
 * Resolve one canvas image reference to a URL the browser can load.
 * @param original - element `original`, either `pur-asset:<id>` or a vault path.
 * @returns the absolute URL.
 */
export function purAssetUrl(original: string): string {
  if (!original.startsWith('pur-asset:')) return assetUrl(original)
  const relative = `${API_BASE}/pur/asset?id=${encodeURIComponent(original.slice('pur-asset:'.length))}`
  return typeof location === 'undefined' ? relative : new URL(relative, location.origin).href
}
/**
 * Notes that embed one canvas image.
 * @param canvas - canvas title as written in the reference.
 * @param file - image file name as written in the reference.
 * @returns vault-relative note paths.
 */
export async function findEmbeddingNotes(canvas: string, file: string): Promise<readonly string[]> {
  const result = await request<{ notes: readonly string[] }>(
    `pur/embedders?canvas=${encodeURIComponent(canvas)}&file=${encodeURIComponent(file)}`,
  )
  return result.notes
}


/** One desktop program the host can launch, as the menu offers it. */
export interface OpenProgramDto {
  /** Stable id the route accepts. */
  readonly id: string
  /** Localized label. */
  readonly label: string
  /** Whether the program was found on this machine. */
  readonly available: boolean
}

/**
 * List the fixed programs the host can open a file with.
 * @returns the entries, unavailable ones included so the menu stays stable.
 */
export async function fetchOpenPrograms(): Promise<readonly OpenProgramDto[]> {
  return (await request<{ programs: OpenProgramDto[] }>('system/programs')).programs
}

/**
 * Ask the host to open one file with a desktop program.
 * @param target - vault-relative path or `pur-asset:<id>`.
 * @param program - program id from {@link fetchOpenPrograms}.
 */
export async function openFileWith(target: string, program: string): Promise<void> {
  await request('system/open', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target, program }),
  })
}


/** One saved code node, as the library stores it. */
export interface CodeSnippetDto {
  /** Stable id. */
  readonly id: string
  /** Menu label. */
  readonly title: string
  /** Body of `function process(inputs)`. */
  readonly code: string
  /** Input pins. */
  readonly inputs: readonly { readonly id: string; readonly label: string }[]
  /** Output pins. */
  readonly outputs: readonly { readonly id: string; readonly label: string }[]
}

/**
 * Read the code snippet library.
 * @returns the saved snippets.
 */
export async function fetchCodeSnippets(): Promise<readonly CodeSnippetDto[]> {
  return (await request<{ nodes: CodeSnippetDto[] }>('pur/code-nodes')).nodes
}

/**
 * Store one snippet, replacing it when the id is already known.
 * @param node - the snippet to keep.
 * @returns the library after the write.
 */
export async function saveCodeSnippet(node: CodeSnippetDto): Promise<readonly CodeSnippetDto[]> {
  return (await request<{ nodes: CodeSnippetDto[] }>('pur/code-nodes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'save', node }),
  })).nodes
}

/**
 * Remove one snippet.
 * @param id - snippet id.
 * @returns the library after the removal.
 */
export async function deleteCodeSnippet(id: string): Promise<readonly CodeSnippetDto[]> {
  return (await request<{ nodes: CodeSnippetDto[] }>('pur/code-nodes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'delete', id }),
  })).nodes
}


/** One element the host reconstructed from a PureRef document. */
/** Placement every imported kind shares. */
interface ImportedPurPlacement {
  /** World position and size. */
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  /** Rotation in degrees. */
  readonly rotation?: number
  /** Mirrored horizontally. */
  readonly flipH?: boolean
  /** Mirrored vertically. */
  readonly flipV?: boolean
  /** Source item was locked. */
  readonly locked?: boolean
  /** Opacity, 0-1. */
  readonly opacity?: number
}

/** One picture the reader produced. */
export interface ImportedPurImage extends ImportedPurPlacement {
  readonly type: 'image'
  /** `pur-asset:<id>` reference. */
  readonly ref: string
}

/** One note the reader produced. */
export interface ImportedPurText extends ImportedPurPlacement {
  readonly type: 'text'
  /** Card body. */
  readonly text: string
  /** Body is bold in the source note. */
  readonly bold?: boolean
  /** Body size in pixels, when the source note set one. */
  readonly fontSize?: number
  /** Text colour as stored by PureRef. */
  readonly textColor?: string
  /** Card fill as stored by PureRef. */
  readonly bgColor?: string
}

/** One group the reader produced, with members in relative coordinates. */
export interface ImportedPurGroup extends ImportedPurPlacement {
  readonly type: 'group'
  /** Group name. */
  readonly name: string
  /** Members. */
  readonly children: readonly ImportedPurElement[]
}

/** One element of an imported PureRef scene. */
export type ImportedPurElement = ImportedPurImage | ImportedPurText | ImportedPurGroup

/**
 * Import one PureRef `.pur`/`.purz` file: the Host stores each embedded picture
 * and returns the reconstructed elements.
 * @param name - the source file name.
 * @param data - base64 file contents.
 * @param canvas - canvas name or `.PurStudio` path that will own the pictures; omitted uses the `附件/` root.
 * @returns the imported elements, unsupported tags, and whether the layout is approximate.
 */
export async function importPurFile(
  name: string,
  data: string,
  canvas?: string,
): Promise<{ elements: readonly ImportedPurElement[]; unsupported: readonly string[]; approximate: boolean }> {
  return request<{ elements: ImportedPurElement[]; unsupported: string[]; approximate: boolean }>('pur/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, data, ...(canvas === undefined || canvas === '' ? {} : { canvas }) }),
  })
}

/** Result of writing the open canvas as a native PureRef `.pur` file. */
export interface PurefExportDto {
  /** Vault-relative path of the written file under `收件箱/`. */
  readonly path: string
  /** Embedded image cards. */
  readonly images: number
  /** Note items: text, note links, code nodes and labels. */
  readonly notes: number
  /** Groups. */
  readonly groups: number
  /** Connection lines written as drawings. */
  readonly drawings: number
  /** Image labels whose bytes could not be read and were skipped. */
  readonly skippedImages: readonly string[]
}

/**
 * Write the current canvas state as a native PureRef `.pur` file.
 * @param path - vault-relative canvas path, used to resolve relative pictures.
 * @param name - requested export base name without its extension.
 * @param document - current elements and viewport from the open canvas.
 * @returns the written path and counts.
 */
export async function exportPurefDocument(path: string, name: string, document: PurStudioDocument): Promise<PurefExportDto> {
  return request<PurefExportDto>('pur/export-puref', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path, name, document }),
  })
}

/** Result of evaluating a code node's snippet in the host. */
export interface PurRunResultDto {
  /** Whether the snippet returned without throwing. */
  ok: boolean
  /** Serialized values keyed by output label. */
  values: Record<string, string>
  /** Failure message, present when `ok` is false. */
  error?: string
  /** Evaluation time in milliseconds. */
  ms: number
}

/**
 * Evaluate a code node's snippet in the host process.
 * @param code - function declaration text, such as `function process(inputs) {...}`.
 * @param inputs - values the connected input pins carry.
 * @returns the serialized outputs and the outcome.
 */
export function runPurCode(code: string, inputs: Record<string, unknown>): Promise<PurRunResultDto> {
  return request<PurRunResultDto>('pur/run-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, inputs }),
  })
}

/** Window event fired after the canvas settings dialog writes a patch. */
export const PUR_SETTINGS_EVENT = 'dsh-obsidian-vault:settings-changed'

/** Settings the canvas honours; defaults are applied by the Host. */
export interface PurClientSettingsDto {
  /** Wall-clock limit for one evaluation, in milliseconds. */
  runTimeoutMs: number
  /** Delay before an edit is written to disk, in milliseconds. */
  saveDelayMs: number
  /** Embedded-image size above which the pane suggests externalizing, in MB. */
  largeCanvasHintMb: number
  /** Initial grid visibility. */
  showGrid: boolean
  /** Whether code nodes may run. */
  allowCodeExecution: boolean
  /** Vault root; empty means auto-detect. */
  vault: string
  /** Directory names skipped while walking. */
  ignore: string[]
  /** Largest note parsed into the index, in bytes. */
  maxFileBytes: number
  /** Total note text kept in memory, in bytes. */
  maxIndexBytes: number
  /** Depth limit for the directory walk. */
  maxDepth: number
  /** Bitmap export multiplier. */
  exportScale: number
  /** Whether PNG exports keep a transparent background. */
  exportTransparent: boolean
  /** JPEG quality for image exports. */
  exportJpgQuality: number
  /** Grid opacity, 0 to 1. */
  gridOpacity: number
  /** Whether dragging latches onto neighbours. */
  snapEnabled: boolean
  /** Whether alignment guides are drawn. */
  showGuides: boolean
  /** Whether the knowledge base is offered in the DSH right Sidebar. */
  showInSidebar: boolean
  /** Whether edits are written automatically. */
  autoSaveEnabled: boolean
  /** Minutes between automatic writes. */
  autoSaveMinutes: number
  /** Snap radius in screen pixels. */
  snapDistance: number
  /** Auto-pan speed ceiling in world units per frame. */
  autoPanMaxSpeed: number
  /** Click tolerance for connections, in screen pixels. */
  lineHitTolerance: number
}

/**
 * Read the canvas settings the Host resolved from the plugin config.
 * @returns the settings subset.
 */
export function fetchPurClientSettings(): Promise<PurClientSettingsDto> {
  return request<PurClientSettingsDto>('pur/settings')
}

/** Fields the settings dialog may write. */
export interface PurSettingsPatch {
  /** Wall-clock limit for one evaluation, in milliseconds. */
  runTimeoutMs?: number
  /** Whether code nodes may run. */
  allowCodeExecution?: boolean
  /** Delay before an edit is written to disk, in milliseconds. */
  saveDelayMs?: number
  /** Embedded-image size that triggers the externalize hint, in MB. */
  largeCanvasHintMb?: number
  /** Initial grid visibility. */
  showGrid?: boolean
  /** Vault root; empty means auto-detect. */
  vault?: string
  /** Directory names skipped while walking. */
  ignore?: string[]
  /** Largest note parsed into the index, in bytes. */
  maxFileBytes?: number
  /** Total note text kept in memory, in bytes. */
  maxIndexBytes?: number
  /** Depth limit for the directory walk. */
  maxDepth?: number
  /** Bitmap export multiplier. */
  exportScale?: number
  /** Whether PNG exports keep a transparent background. */
  exportTransparent?: boolean
  /** JPEG quality for image exports. */
  exportJpgQuality?: number
  /** Grid opacity, 0 to 1. */
  gridOpacity?: number
  /** Whether dragging latches onto neighbours. */
  snapEnabled?: boolean
  /** Whether alignment guides are drawn. */
  showGuides?: boolean
  /** Whether the knowledge base is offered in the DSH right Sidebar. */
  showInSidebar?: boolean
  /** Whether edits are written automatically. */
  autoSaveEnabled?: boolean
  /** Minutes between automatic writes. */
  autoSaveMinutes?: number
  /** Snap radius in screen pixels. */
  snapDistance?: number
  /** Auto-pan speed ceiling in world units per frame. */
  autoPanMaxSpeed?: number
  /** Click tolerance for connections, in screen pixels. */
  lineHitTolerance?: number
}

/**
 * Store the settings the dialog edited and read back the effective values.
 * @param patch - fields to change; omitted fields keep their stored value.
 * @returns the effective settings after the write.
 */
export function savePurClientSettings(patch: PurSettingsPatch): Promise<PurClientSettingsDto> {
  return request<PurClientSettingsDto>('pur/settings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  }).then((settings) => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(PUR_SETTINGS_EVENT))
    return settings
  })
}

/** An image fetched from a remote page or URL and stored as a canvas asset. */
export interface PurRemoteImageDto {
  /** `pur-asset:` reference. */
  readonly ref: string
  /** Pixel width when the image header was readable. */
  readonly width?: number
  /** Pixel height when the image header was readable. */
  readonly height?: number
}

/**
 * Fetch a public image URL, or the Open Graph image of a page, into the canvas
 * asset store.
 * @param url - public HTTP(S) page or image URL.
 * @param canvas - owning canvas name or `.PurStudio` path; omitted falls back to the `附件/` root.
 * @returns the stored asset reference and dimensions when known.
 */
export function fetchPurRemoteImage(url: string, canvas?: string): Promise<PurRemoteImageDto> {
  return request<PurRemoteImageDto>('pur/fetch-image', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, ...(canvas === undefined || canvas === '' ? {} : { canvas }) }),
  })
}

/** Result of pinning or unpinning the popped-out canvas window. */
export interface PurWindowTopmostDto {
  /** Whether the window carries the OS always-on-top flag after the request. */
  readonly pinned: boolean
}

/**
 * Set or clear the always-on-top flag on the popped-out canvas window. The Host
 * acts on the foreground window and checks that its title contains `title`.
 * @param pinned - desired always-on-top state.
 * @param title - popout page title, used to verify the foreground window.
 * @returns the observed pinned state.
 */
export function setPurWindowTopmost(pinned: boolean, title: string): Promise<PurWindowTopmostDto> {
  return request<PurWindowTopmostDto>('pur/window-topmost', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pinned, title }),
  })
}
