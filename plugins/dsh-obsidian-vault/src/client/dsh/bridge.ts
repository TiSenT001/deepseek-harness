/**
 * Runtime adapter between the vault workspace and the optional DSH client
 * services. It resolves the conversation, Sessions, Workspace, and layout
 * services at call time, inserts quotes, reference chips, and real image
 * attachments into a target Session draft without sending, reveals and focuses
 * the target, and opens `@笔记` chips in the mounted vault workspace.
 *
 * The image attachment path reads the current DSH `ConversationController`
 * runtime methods (`createDrafts`, `releaseDraftAttachments`) that sit outside
 * the public `IConversation` type, guarded by feature detection; an older or
 * reshaped client falls back to a path reference or a visible error instead of
 * throwing.
 * @module dsh-obsidian-vault/client/dsh/bridge
 */
import { assetUrl, fetchPurRemoteImage, purAssetUrl } from '../api-vault.ts'
import { NOTE_SOURCE } from '../composer/note-trigger.ts'
import type { Translate } from '../i18n.ts'
import {
  contentKindOfPath,
  formatByteSize,
  formatSelectionQuote,
  imageFileName,
  isSupportedImageMime,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_INSERT,
  normalizeImageMime,
  purImageName,
  purImageSource,
  referenceLabelForPath,
  titleForPath,
  type QuoteLabels,
} from './content.ts'
import { convertImageBlobToPng } from './image-convert.ts'
import {
  buildConversationLinkSnapshot,
  currentConversationId,
  type ConversationLinkSnapshot,
} from './targets.ts'
import type {
  ConversationAddTarget,
  ConversationContentRequest,
  ConversationInputLike,
  ConversationLinkErrorCode,
  ConversationServiceLike,
  DraftAttachmentLike,
  LayoutServiceLike,
  PurImageInput,
  ReferenceInsertLike,
  SessionBindingLike,
  SessionListStateLike,
  SessionReferenceLike,
  SessionsServiceLike,
  UiWorkspaceLike,
  VaultRegistration,
  WorkspaceListStateLike,
  WorkspacesServiceLike,
} from './types.ts'

/** A failure carrying the branch that produced it, with a user-facing message. */
export class ConversationLinkError extends Error {
  /** Stable branch code for callers and tests. */
  readonly code: ConversationLinkErrorCode

  /**
   * @param code - failure branch.
   * @param message - localized user-facing message.
   */
  constructor(code: ConversationLinkErrorCode, message: string) {
    super(message)
    this.name = 'ConversationLinkError'
    this.code = code
  }
}

/** Injectable image I/O; omitted fields use the plugin routes and a browser canvas. */
export interface ConversationImageDeps {
  /** Fetch one asset, data, or remote URL. */
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>
  /** Rasterize an unsupported image format to PNG. */
  readonly convertToPng: (blob: Blob, name: string) => Promise<File>
  /** Vault asset route builder. */
  readonly assetUrl: (path: string) => string
  /** `pur-asset:`/vault asset route builder. */
  readonly purAssetUrl: (original: string) => string
  /** Host proxy that stores one remote image into the canvas asset store. */
  readonly fetchRemoteImage?: (url: string) => Promise<{ readonly ref: string }>
  /** Per-image byte ceiling. */
  readonly maxBytes: number
  /** Per-insertion image count ceiling. */
  readonly maxImages: number
}

/** Construction options for {@link createConversationBridge}. */
export interface ConversationBridgeOptions {
  /** Resolve one optional DSH client service by name. */
  readonly getService: (name: string) => unknown
  /** Current translator; read per message so a language switch applies. */
  readonly t: () => Translate
  /** Main panel id the vault is registered under; note jumps reveal it. */
  readonly panelId?: string
  /** Image I/O overrides for tests; omitted values use the browser defaults. */
  readonly image?: Partial<ConversationImageDeps>
  /** Schedule a composer focus retry after navigation; defaults to two animation frames. */
  readonly scheduleFocus?: (focus: () => void) => void
}

/** The vault workspace's face over the optional DSH conversation services. */
export interface ConversationBridge {
  /** Whether the conversation and Sessions services resolved. */
  readonly available: () => boolean
  /** Id of the currently visible regular conversation, when one is open. */
  readonly currentConversationId: () => string | undefined
  /** Current chooser snapshot; identity-stable while the DSH lists are unchanged. */
  readonly getSnapshot: () => ConversationLinkSnapshot
  /** Subscribe to Session and Workspace list changes. */
  readonly subscribe: (listener: () => void) => () => void
  /** Insert content into an existing Session or a fresh Workspace conversation. */
  readonly addContent: (
    request: ConversationContentRequest,
    target: ConversationAddTarget,
  ) => Promise<{ readonly sessionId: string }>
  /** Open one vault path in the mounted workspace, or reveal the main panel with it pending. */
  readonly openNote: (path: string) => boolean
  /** Register one mounted vault workspace for note jumps; returns its disposer. */
  readonly registerVault: (registration: VaultRegistration) => () => void
}

/** Resolved optional DSH services for one call. */
interface ResolvedServices {
  readonly conversation: ConversationServiceLike
  readonly sessions: SessionsServiceLike
  readonly uiWorkspace?: UiWorkspaceLike
  readonly workspaces?: WorkspacesServiceLike
  readonly layout?: LayoutServiceLike
}

/** Image source descriptor before bytes are read. */
type ImageSpec =
  | { readonly kind: 'vault'; readonly path: string }
  | { readonly kind: 'pur'; readonly element: PurImageInput }

/** Default image I/O: the plugin asset routes and a browser canvas conversion. */
const DEFAULT_IMAGE_DEPS: ConversationImageDeps = {
  fetch: (url, init) => globalThis.fetch(url, init),
  convertToPng: convertImageBlobToPng,
  assetUrl: path => assetUrl(path),
  purAssetUrl: original => purAssetUrl(original),
  fetchRemoteImage: async (url) => {
    const result = await fetchPurRemoteImage(url)
    return { ref: result.ref }
  },
  maxBytes: MAX_IMAGE_BYTES,
  maxImages: MAX_IMAGES_PER_INSERT,
}

/** Error text of an unknown throwable. */
function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** Localized quote line prefixes. */
function quoteLabels(t: Translate): QuoteLabels {
  return {
    heading: t('convQuoteHeading'),
    path: t('convQuotePath'),
    title: t('convQuoteTitle'),
    section: t('convQuoteSection'),
  }
}

/** Composer reference chip for one vault path (notes serialize their Markdown; others their metadata/text). */
function referenceForPath(path: string): ReferenceInsertLike {
  return {
    source: NOTE_SOURCE,
    ref: path,
    label: referenceLabelForPath(path),
    appearance: 'file',
    clipboardText: `@[[${path}]]`,
  }
}

/** Resolve the DSH services the bridge can use, or undefined when conversation/sessions are absent. */
function resolveServices(getService: (name: string) => unknown): ResolvedServices | undefined {
  const conversation = getService('conversation') as Partial<ConversationServiceLike> | undefined
  const sessions = getService('sessions') as Partial<SessionsServiceLike> | undefined
  if (conversation === undefined || sessions === undefined) return undefined
  if (typeof conversation.input?.for !== 'function') return undefined
  if (typeof sessions.retain !== 'function' || typeof sessions.list?.getSnapshot !== 'function'
    || typeof sessions.list?.subscribe !== 'function') return undefined
  const uiWorkspace = getService('uiWorkspace') as UiWorkspaceLike | undefined
  const workspaces = getService('workspaces') as WorkspacesServiceLike | undefined
  const layout = getService('layout') as LayoutServiceLike | undefined
  return {
    conversation: conversation as ConversationServiceLike,
    sessions: sessions as SessionsServiceLike,
    ...(uiWorkspace === undefined ? {} : { uiWorkspace }),
    ...(workspaces === undefined ? {} : { workspaces }),
    ...(layout === undefined ? {} : { layout }),
  }
}

/** Retry focus once the newly opened Conversation had a render pass. */
function defaultScheduleFocus(focus: () => void): void {
  if (typeof requestAnimationFrame !== 'function') return
  requestAnimationFrame(() => {
    requestAnimationFrame(focus)
  })
}

/** Call focus without letting a detached composer abort the insertion result. */
function focusComposer(input: ConversationInputLike, schedule: (focus: () => void) => void): void {
  const attempt = (): void => {
    try {
      input.focus()
    } catch (_focusUnavailable) {
      // Focus is best effort; the draft insertion already succeeded.
    }
  }
  attempt()
  schedule(attempt)
}

/** A path a failed image attachment can still reference, when one exists. */
function fallbackPathOf(spec: ImageSpec): string | undefined {
  if (spec.kind === 'vault') return spec.path
  const original = spec.element.original.trim()
  if (original === '' || original.startsWith('pur-asset:') || original.startsWith('data:')
    || /^https?:\/\//iu.test(original)) return undefined
  return original
}

/** One image read failure. */
function readError(tr: Translate, detail: string): ConversationLinkError {
  return new ConversationLinkError('imageRead', tr('convErrorImageRead').replace('{detail}', detail))
}

/** One image format failure. */
function typeError(tr: Translate, detail: string): ConversationLinkError {
  return new ConversationLinkError('imageType', tr('convErrorImageType').replace('{detail}', detail))
}

/** One image size failure. */
function sizeError(tr: Translate, bytes: number, deps: ConversationImageDeps): ConversationLinkError {
  return new ConversationLinkError(
    'imageSize',
    tr('convErrorImageSize').replace('{size}', formatByteSize(bytes)).replace('{limit}', formatByteSize(deps.maxBytes)),
  )
}

/**
 * Turn one fetched image response into a draft-ready File: supported raster
 * formats pass through under a normalized name; anything else is rasterized to
 * PNG. Oversized images fail before a draft exists.
 */
async function fileFromResponse(
  response: Response,
  rawName: string,
  deps: ConversationImageDeps,
  tr: Translate,
): Promise<File> {
  const blob = await response.blob().catch((cause: unknown) => {
    throw readError(tr, messageOf(cause))
  })
  const mime = normalizeImageMime(response.headers.get('content-type'), rawName)
  if (mime === undefined) throw typeError(tr, rawName)
  if (blob.size > deps.maxBytes) throw sizeError(tr, blob.size, deps)
  if (isSupportedImageMime(mime)) {
    return new File([blob], imageFileName(rawName, mime), { type: mime })
  }
  let converted: File
  try {
    converted = await deps.convertToPng(blob, imageFileName(rawName, 'image/png'))
  } catch (cause) {
    throw typeError(tr, messageOf(cause))
  }
  if (converted.size > deps.maxBytes) throw sizeError(tr, converted.size, deps)
  return converted
}

/** Fetch one same-origin or data URL and require a successful response. */
async function fetchAsset(url: string, deps: ConversationImageDeps, tr: Translate): Promise<Response> {
  const response = await deps.fetch(url, url.startsWith('data:') ? undefined : { credentials: 'same-origin' })
    .catch((cause: unknown) => {
      throw readError(tr, messageOf(cause))
    })
  if (!response.ok) throw readError(tr, `HTTP ${response.status}`)
  return response
}

/** Read one image element or vault image into a draft-ready File. */
async function readImageFile(spec: ImageSpec, deps: ConversationImageDeps, tr: Translate): Promise<File> {
  if (spec.kind === 'vault') {
    const response = await fetchAsset(deps.assetUrl(spec.path), deps, tr)
    return fileFromResponse(response, spec.path, deps, tr)
  }
  const source = purImageSource(spec.element, deps.assetUrl, deps.purAssetUrl)
  if (source === undefined) throw readError(tr, purImageName(spec.element))
  if (source.kind !== 'remote') {
    const response = await fetchAsset(source.url, deps, tr)
    return fileFromResponse(response, source.name, deps, tr)
  }
  // Remote canvas images: try the Host image proxy first (it uses the configured
  // outbound proxy), then the URL directly when the proxy route is unavailable.
  let proxied: Response | undefined
  if (deps.fetchRemoteImage !== undefined) {
    try {
      const stored = await deps.fetchRemoteImage(source.url)
      const response = await deps.fetch(deps.purAssetUrl(stored.ref), { credentials: 'same-origin' })
      if (response.ok) proxied = response
    } catch (_proxyUnavailable) {
      proxied = undefined
    }
  }
  let response = proxied
  if (response === undefined) {
    response = await deps.fetch(source.url, { credentials: 'omit' }).catch((cause: unknown) => {
      throw readError(tr, messageOf(cause))
    })
    if (!response.ok) throw readError(tr, `HTTP ${response.status}`)
  }
  return fileFromResponse(response, source.name, deps, tr)
}

/**
 * Insert one request into a retained Session's composer draft. Quotes are
 * inserted as atomic quote nodes, Markdown and other files as `obsidian-notes`
 * reference chips, and images as real draft attachments when the runtime
 * supports them (falling back to path references when it does not).
 * @param request - content to insert.
 * @param sessionId - target Session id.
 * @param binding - target Session binding.
 * @param input - target composer facade.
 * @param services - resolved DSH services.
 * @param imageDeps - image I/O.
 * @param t - translator.
 * @throws {ConversationLinkError} with the failing branch when insertion is refused.
 */
async function insertContent(
  request: ConversationContentRequest,
  sessionId: string,
  binding: SessionBindingLike,
  input: ConversationInputLike,
  services: ResolvedServices,
  imageDeps: ConversationImageDeps,
  t: () => Translate,
): Promise<void> {
  const tr = t()
  const sessionState = binding.session.getSnapshot()
  if (sessionState.removed === true) {
    throw new ConversationLinkError('session', tr('convErrorSession').replace('{detail}', 'session removed'))
  }
  const phase = input.state?.getSnapshot().phase
  if (phase !== undefined && phase !== 'plain') throw new ConversationLinkError('locked', tr('convErrorLocked'))

  if (request.kind === 'selection') {
    const quote = formatSelectionQuote({
      path: request.path,
      title: request.title?.trim() || titleForPath(request.path),
      selection: request.selection,
      ...(request.heading === undefined ? {} : { heading: request.heading }),
      labels: quoteLabels(tr),
    })
    if (quote === undefined) throw new ConversationLinkError('empty', tr('convErrorEmpty'))
    if (!input.insertQuote(quote.text, quote.summary)) throw new ConversationLinkError('locked', tr('convErrorLocked'))
    return
  }

  const references: ReferenceInsertLike[] = []
  const imageSpecs: ImageSpec[] = []
  if (request.kind === 'paths') {
    if (request.paths.length === 0) throw new ConversationLinkError('empty', tr('convErrorEmpty'))
    for (const path of request.paths) {
      if (contentKindOfPath(path) === 'image') imageSpecs.push({ kind: 'vault', path })
      else references.push(referenceForPath(path))
    }
  } else {
    if (request.images.length === 0) throw new ConversationLinkError('empty', tr('convErrorEmpty'))
    for (const element of request.images) imageSpecs.push({ kind: 'pur', element })
  }

  const controller = services.conversation
  const canAttach = typeof controller.createDrafts === 'function'
    && typeof controller.releaseDraftAttachments === 'function'
    && typeof input.addAttachments === 'function'
  let files: File[] = []
  let fallbackNotice = false
  if (imageSpecs.length > 0) {
    if (imageSpecs.length > imageDeps.maxImages) {
      throw new ConversationLinkError('imageCount', tr('convErrorImageCount').replace('{count}', String(imageDeps.maxImages)))
    }
    if (!canAttach) {
      for (const spec of imageSpecs) {
        const fallback = fallbackPathOf(spec)
        if (fallback === undefined) throw new ConversationLinkError('attachmentUnsupported', tr('convErrorAttachmentUnsupported'))
        references.push(referenceForPath(fallback))
      }
      fallbackNotice = true
      // Path references keep the user's selection order even though images were
      // collected in a second pass.
      if (request.kind === 'paths') {
        const order = new Map(request.paths.map((path, index) => [path, index]))
        references.sort((left, right) =>
          (order.get(left.ref) ?? Number.MAX_SAFE_INTEGER) - (order.get(right.ref) ?? Number.MAX_SAFE_INTEGER))
      }
    } else {
      files = await Promise.all(imageSpecs.map(spec => readImageFile(spec, imageDeps, tr)))
    }
  }

  if (references.length === 0 && files.length === 0 && !fallbackNotice) {
    throw new ConversationLinkError('empty', tr('convErrorEmpty'))
  }
  if (references.length > 0 && input.canInsertReferences?.() === false) {
    throw new ConversationLinkError('locked', tr('convErrorLocked'))
  }

  let drafts: readonly DraftAttachmentLike[] = []
  const releaseOnly = (): void => {
    if (drafts.length === 0) return
    // Keep the controller as the receiver: its draft registry is instance state.
    controller.releaseDraftAttachments?.(drafts)
    drafts = []
  }
  const rollbackAttachments = (): void => {
    if (drafts.length === 0) return
    for (const draft of drafts) {
      try {
        input.removeAttachment?.(draft.id)
      } catch (_detachedComposer) {
        // The composer may already be detached; releasing the drafts still drops their browser objects.
      }
    }
    releaseOnly()
  }

  if (files.length > 0 && canAttach) {
    const uploadImages = binding.session.getSnapshot().subagent == null
    try {
      // Call through the controller so `this` stays the runtime ConversationController.
      drafts = controller.createDrafts?.(sessionId, files, uploadImages) ?? []
    } catch (cause) {
      throw typeError(tr, messageOf(cause))
    }
    if (drafts.length !== files.length) {
      controller.releaseDraftAttachments?.(drafts)
      drafts = []
      throw new ConversationLinkError('unexpected', tr('convErrorUnexpected').replace('{detail}', 'draft creation returned no attachment'))
    }
    if (input.addAttachments?.(drafts.map(draft => draft.id)) !== true) {
      releaseOnly()
      throw new ConversationLinkError('locked', tr('convErrorLocked'))
    }
  }

  if (references.length > 0 && !input.addReferences(references)) {
    rollbackAttachments()
    throw new ConversationLinkError('insert', tr('convErrorInsert'))
  }

  if (fallbackNotice) input.notify?.('info', tr('convFallbackImage'))
}

/**
 * Build the workspace's conversation bridge.
 * @param options - service resolver, translator, and test overrides.
 * @returns the bridge used by the vault page and the `@笔记` reference source.
 */
export function createConversationBridge(options: ConversationBridgeOptions): ConversationBridge {
  const { getService, t } = options
  const panelId = options.panelId ?? 'obsidian'
  const imageDeps: ConversationImageDeps = { ...DEFAULT_IMAGE_DEPS, ...options.image }
  const scheduleFocus = options.scheduleFocus ?? defaultScheduleFocus
  const vaults = new Set<VaultRegistration>()
  let pendingNote: string | undefined
  let snapshotCache: {
    readonly sessions: SessionListStateLike | undefined
    readonly workspaces: WorkspaceListStateLike | undefined
    readonly value: ConversationLinkSnapshot
  } | undefined

  const services = (): ResolvedServices | undefined => resolveServices(getService)

  const snapshot = (): ConversationLinkSnapshot => {
    const resolved = services()
    const sessions = resolved?.sessions.list.getSnapshot()
    const workspaces = resolved?.workspaces?.list.getSnapshot()
    if (snapshotCache !== undefined && snapshotCache.sessions === sessions && snapshotCache.workspaces === workspaces) {
      return snapshotCache.value
    }
    const value = buildConversationLinkSnapshot(resolved !== undefined, sessions, workspaces)
    snapshotCache = { sessions, workspaces, value }
    return value
  }

  const subscribe = (listener: () => void): (() => void) => {
    const resolved = services()
    if (resolved === undefined) return () => undefined
    const disposers: (() => void)[] = [resolved.sessions.list.subscribe(listener)]
    const workspaceList = resolved.workspaces?.list
    if (workspaceList !== undefined && typeof workspaceList.subscribe === 'function') {
      disposers.push(workspaceList.subscribe(listener))
    }
    return () => {
      for (const dispose of disposers) dispose()
    }
  }

  const addContent = async (
    request: ConversationContentRequest,
    target: ConversationAddTarget,
  ): Promise<{ readonly sessionId: string }> => {
    const tr = t()
    const resolved = services()
    if (resolved === undefined) throw new ConversationLinkError('unavailable', tr('convUnavailable'))
    if (target.sessionId === undefined && target.workspaceId === undefined) {
      throw new ConversationLinkError('empty', tr('convErrorEmpty'))
    }
    let sessionId = target.sessionId
    if (sessionId === undefined) {
      const workspaceId = target.workspaceId
      if (workspaceId === undefined || resolved.uiWorkspace?.connectWorkspace === undefined) {
        throw new ConversationLinkError('create', tr('convErrorCreate').replace('{detail}', tr('convUnavailable')))
      }
      try {
        sessionId = await resolved.uiWorkspace.connectWorkspace(workspaceId)
      } catch (cause) {
        throw new ConversationLinkError('create', tr('convErrorCreate').replace('{detail}', messageOf(cause)))
      }
    }
    const targetId = sessionId
    let reference: SessionReferenceLike | undefined
    try {
      try {
        reference = resolved.sessions.retain(targetId, { source: 'obsidianVault' })
      } catch (cause) {
        throw new ConversationLinkError('session', tr('convErrorSession').replace('{detail}', messageOf(cause)))
      }
      let binding: SessionBindingLike
      try {
        binding = await reference.ready
      } catch (cause) {
        throw new ConversationLinkError('session', tr('convErrorSession').replace('{detail}', messageOf(cause)))
      }
      let input: ConversationInputLike
      try {
        input = resolved.conversation.input.for(binding.ctx)
      } catch (cause) {
        throw new ConversationLinkError('session', tr('convErrorSession').replace('{detail}', messageOf(cause)))
      }
      try {
        await insertContent(request, targetId, binding, input, resolved, imageDeps, t)
      } catch (cause) {
        if (cause instanceof ConversationLinkError) throw cause
        throw new ConversationLinkError('unexpected', tr('convErrorUnexpected').replace('{detail}', messageOf(cause)))
      }
      if (target.open) {
        if (resolved.uiWorkspace?.openSession === undefined) {
          throw new ConversationLinkError('open', tr('convErrorOpen').replace('{detail}', tr('convUnavailable')))
        }
        try {
          resolved.uiWorkspace.openSession(targetId)
        } catch (cause) {
          throw new ConversationLinkError('open', tr('convErrorOpen').replace('{detail}', messageOf(cause)))
        }
      }
      focusComposer(input, scheduleFocus)
      return { sessionId: targetId }
    } finally {
      reference?.release()
    }
  }

  const openNote = (path: string): boolean => {
    const registrations = [...vaults]
    const visible = registrations.find((registration) => {
      try {
        return registration.isVisible()
      } catch (_visibilityUnavailable) {
        // A detached workspace cannot reveal a note; treat it as hidden.
        return false
      }
    })
    if (visible !== undefined) {
      visible.openPath(path)
      return true
    }
    const layout = services()?.layout
    if (layout?.selectPanel !== undefined) {
      try {
        pendingNote = path
        layout.selectPanel(panelId)
        return true
      } catch (_panelUnavailable) {
        pendingNote = undefined
      }
    }
    const fallback = registrations[0]
    if (fallback !== undefined) {
      fallback.openPath(path)
      return true
    }
    return false
  }

  const registerVault = (registration: VaultRegistration): (() => void) => {
    vaults.add(registration)
    if (pendingNote !== undefined && (registration.surface === 'main' || registration.isVisible())) {
      const path = pendingNote
      pendingNote = undefined
      registration.openPath(path)
    }
    return () => {
      vaults.delete(registration)
    }
  }

  return {
    available: () => services() !== undefined,
    currentConversationId: () => currentConversationId(services()?.sessions.list.getSnapshot()),
    getSnapshot: snapshot,
    subscribe,
    addContent,
    openNote,
    registerVault,
  }
}
