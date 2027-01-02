/**
 * Pure path rules for the "Move to…" prompt: turn typed or pasted text (vault
 * relative paths, backslash paths, or absolute paths inside the vault) into a
 * normalized vault-relative folder path, and report where each entry lands.
 * @module dsh-obsidian-vault/client/ui/move-target
 */

/** Outcome of reading the Move To prompt's text. */
export type MoveTargetResult =
  | { readonly kind: 'target'; readonly folder: string }
  | { readonly kind: 'error'; readonly reason: 'outside-vault' }

/**
 * Normalize a folder typed or pasted into the Move To prompt.
 *
 * Empty text, `.`, `/`, `\`, and any run of separators mean the vault root
 * (`''`). Both `/` and `\` separate segments, leading and trailing separators
 * are ignored, and `.` segments drop out. Absolute paths are accepted only when
 * they lie inside `vaultRoot`; `..` may not climb above the root.
 * @param raw - the prompt's text.
 * @param vaultRoot - the vault's absolute directory from the status route; an
 *   empty or omitted root rejects every absolute input.
 * @returns the normalized vault-relative folder path, or an `outside-vault`
 *   error for an absolute path outside the vault or a `..` that escapes it.
 */
export function normalizeMoveTarget(raw: string, vaultRoot?: string): MoveTargetResult {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { kind: 'target', folder: '' }
  const root = vaultRoot === undefined ? undefined : splitRoot(vaultRoot)
  const segments = inputSegments(trimmed, root)
  if (segments === undefined) return { kind: 'error', reason: 'outside-vault' }
  const resolved = resolveSegments(segments)
  if (resolved === undefined) return { kind: 'error', reason: 'outside-vault' }
  return { kind: 'target', folder: resolved.join('/') }
}

/** Where moving one entry to a folder places it. */
export type MoveDestination =
  | { readonly kind: 'move'; readonly destination: string }
  | { readonly kind: 'noop'; readonly destination: string }
  | { readonly kind: 'error'; readonly reason: 'into-self' }

/**
 * Compute the destination of moving one entry into a folder.
 * @param path - the entry's current vault-relative path.
 * @param folder - normalized target folder; `''` is the vault root.
 * @returns the destination, `noop` when it already sits there, or
 *   `into-self` when the destination is the entry or one of its descendants.
 */
export function moveDestination(path: string, folder: string): MoveDestination {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const destination = folder.length === 0 ? name : `${folder}/${name}`
  if (destination === path) return { kind: 'noop', destination }
  if (destination.startsWith(`${path}/`)) return { kind: 'error', reason: 'into-self' }
  return { kind: 'move', destination }
}

/** Windows drive form (`C:`) or a UNC prefix (`\\server`). */
function hasAbsolutePrefix(text: string): boolean {
  return /^[A-Za-z]:/.test(text) || /^[\\/]{2}[^\\/]/.test(text)
}

/** Split a vault root into its absolute prefix and lowercased relative segments. */
function splitRoot(root: string): { readonly prefix: string; readonly segments: readonly string[] } {
  const text = root.trim().replace(/\\/g, '/')
  const drive = /^([A-Za-z]:)\/(.*)$/.exec(text)
  if (drive !== null) {
    const rest = drive[2] ?? ''
    return {
      prefix: `${drive[1]?.toLowerCase() ?? ''}/`,
      segments: rest.split('/').filter(segment => segment.length > 0 && segment !== '.').map(segment => segment.toLowerCase()),
    }
  }
  if (text.startsWith('//')) {
    // UNC root `//server/share/...`: server and share are fixed, the rest is relative.
    const parts = text.slice(2).split('/').filter(segment => segment.length > 0)
    const share = parts.slice(0, 2).join('/')
    return {
      prefix: `//${share.toLowerCase()}/`,
      segments: parts.slice(2).map(segment => segment.toLowerCase()),
    }
  }
  if (text.startsWith('/')) {
    return {
      prefix: '/',
      segments: text.slice(1).split('/').filter(segment => segment.length > 0).map(segment => segment.toLowerCase()),
    }
  }
  return { prefix: '', segments: [] }
}

/**
 * Split the input into raw segments, dropping a matching vault-root prefix for
 * absolute paths. A single leading `/` or `\` without a drive or UNC share is
 * root-relative; a leading `/` that matches a POSIX vault root is absolute.
 * @returns undefined when an absolute input lies outside `root`.
 */
function inputSegments(text: string, root: { readonly prefix: string; readonly segments: readonly string[] } | undefined): readonly string[] | undefined {
  const unified = text.replace(/\\/g, '/')
  if (!hasAbsolutePrefix(text)) {
    // A POSIX absolute vault root (`/home/me/vault`) starts with one slash and
    // is only recognized when the root itself is POSIX-absolute.
    const posixRoot = unified.startsWith('/') && root !== undefined && root.prefix.startsWith('/') && !root.prefix.startsWith('//')
    if (posixRoot) {
      const loweredRoot = root.prefix.toLowerCase()
      const loweredInput = unified.toLowerCase()
      // `/` alone is the root; a path under a POSIX root must name it.
      if (loweredInput !== '/' && !loweredInput.startsWith(loweredRoot)) return undefined
    } else {
      return unified.split('/').filter(segment => segment.length > 0)
    }
  }
  if (root === undefined || root.prefix.length === 0) return undefined
  if (!unified.toLowerCase().startsWith(root.prefix)) return undefined
  const rest = unified.slice(root.prefix.length).split('/').filter(segment => segment.length > 0)
  // Vault root segments must appear in order right after the prefix; `..` is
  // never allowed in the vault's own path, so a `..` in the input cannot undo
  // a root segment and always escapes.
  const lowered = rest.map(segment => segment.toLowerCase())
  for (const segment of root.segments) {
    if (lowered[0] !== segment) return undefined
    rest.shift()
    lowered.shift()
  }
  return rest
}

/**
 * Apply `.` and `..` to raw segments.
 * @returns normalized segments, or undefined when `..` climbs above the root.
 */
function resolveSegments(segments: readonly string[]): string[] | undefined {
  const stack: string[] = []
  for (const segment of segments) {
    if (segment === '.' || segment.length === 0) continue
    if (segment === '..') {
      if (stack.length === 0) return undefined
      stack.pop()
      continue
    }
    stack.push(segment)
  }
  return stack
}
