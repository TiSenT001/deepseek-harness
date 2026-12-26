/**
 * Structural types the vault workspace uses to talk to the optional DSH client
 * services, plus the content requests the "add to conversation" feature moves.
 * DSH client packages are not dependencies of this plugin, so every service is
 * described by the narrow slice this plugin calls and resolved at call time; a
 * composition without them keeps the feature hidden.
 * @module dsh-obsidian-vault/client/dsh/types
 */

/** Observable snapshot face shared by the DSH client stores. */
export interface ObservableLike<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

/** One Session row of the Host list. */
export interface SessionSummaryLike {
  readonly id: string
  readonly title?: string
  readonly displayTitle?: string
  readonly cwd?: string
  readonly parentId?: string
  /** Durable origin; subagent and side Sessions are never insertion targets. */
  readonly origin?: string
  readonly blank?: boolean
  readonly updatedAt?: number
  readonly retainedBy?: Readonly<Record<string, number | undefined>>
}

/** Session list snapshot, newest first in `ids`. */
export interface SessionListStateLike {
  readonly ids: readonly string[]
  readonly byId: Readonly<Record<string, SessionSummaryLike | undefined>>
}

/** One Workspace row of the Host list. */
export interface WorkspaceViewLike {
  readonly workspaceId: string
  readonly title?: string
  readonly path?: string
  readonly sessionIds?: readonly string[]
  readonly createdAt?: string
  readonly updatedAt?: string
}

/** Workspace list snapshot. */
export interface WorkspaceListStateLike {
  readonly items: readonly WorkspaceViewLike[]
  readonly archivedSessionIds?: readonly string[]
}

/** Retained Session state read before insertion. */
export interface SessionSnapshotLike {
  readonly removed?: boolean
  /** Non-null for a subagent continuation, which rejects image uploads. */
  readonly subagent?: unknown | null
}

/** A retained Session binding: the Session scope and its object-layer face. */
export interface SessionBindingLike {
  readonly sessionId: string
  /** Agent-scoped context accepted by `conversation.input.for`. */
  readonly ctx: unknown
  readonly session: { getSnapshot(): SessionSnapshotLike }
}

/** One owned retention of a Session generation. */
export interface SessionReferenceLike {
  readonly sessionId: string
  /** Resolves once the shared initial Session open attempt settled. */
  readonly ready: Promise<SessionBindingLike>
  release(): void
}

/** Sessions service slice: the list snapshot and retention. */
export interface SessionsServiceLike {
  readonly list: ObservableLike<SessionListStateLike>
  retain(target: string, options: { readonly source: string }): SessionReferenceLike
}

/** Compact composer display for one quote. */
export interface QuoteSummaryLike {
  readonly label: string
  readonly title: string
  readonly detail?: string | undefined
  readonly body: string
}

/** One reference chip inserted into a composer draft. */
export interface ReferenceInsertLike {
  readonly source: string
  readonly ref: string
  readonly label: string
  readonly appearance?: 'session' | 'file' | 'folder'
  readonly clipboardText: string
}

/** Runtime draft attachment descriptor; only its id is read back here. */
export interface DraftAttachmentLike {
  readonly id: string
}

/** Per-Session composer input facade slice. */
export interface ConversationInputLike {
  /** Insert one nonblank selection as an atomic quote. */
  insertQuote(text: string, summary?: QuoteSummaryLike): boolean
  /** Insert reference chips after the retained selection. */
  addReferences(references: readonly ReferenceInsertLike[]): boolean
  /** Whether reference and quote insertion is currently accepted. */
  canInsertReferences?(): boolean
  /** Append draft attachment ids; returns false while admission is locked. */
  addAttachments?(ids: readonly string[]): boolean
  /** Remove one draft attachment id (rollback path). */
  removeAttachment?(id: string): boolean
  /** Return the keyboard to this Session's composer. */
  focus(): void
  /** Surface a composer notice; optional for older DSH clients. */
  notify?(level: 'info' | 'error', text: string): void
  /** Published input state; only the submit phase is read. */
  readonly state?: ObservableLike<{ readonly phase?: string }>
}

/** Conversation service slice: public input registry plus runtime draft controller methods. */
export interface ConversationServiceLike {
  readonly input: { for(actx: unknown): ConversationInputLike }
  /**
   * Runtime-only draft attachment creation (on the current DSH
   * ConversationController, outside the public `IConversation` type). Feature
   * detection keeps an older or reshaped client from throwing.
   */
  createDrafts?(sessionId: string, files: readonly File[], uploadImages: boolean): readonly DraftAttachmentLike[]
  /** Runtime-only release of created drafts, used when admission is refused. */
  releaseDraftAttachments?(attachments: readonly DraftAttachmentLike[]): void
}

/** Workspace navigation slice. */
export interface UiWorkspaceLike {
  openSession(sessionId: string): void
  connectWorkspace(workspaceId: string): Promise<string>
}

/** Layout slice used to reveal the vault main panel for a note jump. */
export interface LayoutServiceLike {
  selectPanel(panelId: string | null): void
}

/** Workspaces service slice. */
export interface WorkspacesServiceLike {
  readonly list: ObservableLike<WorkspaceListStateLike>
}

/** A selected canvas image, independent of the kernel's element type. */
export interface PurImageInput {
  readonly title?: string
  readonly original: string
  readonly dataURL?: string
}

/** The content a context-menu entry asks to put into a conversation draft. */
export type ConversationContentRequest =
  | {
    readonly kind: 'selection'
    readonly path: string
    readonly selection: string
    readonly title?: string
    readonly heading?: string
  }
  | { readonly kind: 'paths'; readonly paths: readonly string[] }
  | { readonly kind: 'pur-images'; readonly images: readonly PurImageInput[] }

/** Where one insertion goes: an existing Session or a fresh conversation in a Workspace. */
export interface ConversationAddTarget {
  readonly sessionId?: string
  readonly workspaceId?: string
  /** Reveal the target Conversation after insertion. */
  readonly open: boolean
}

/** Stable failure branches of the add-to-conversation flow. */
export type ConversationLinkErrorCode =
  | 'unavailable'
  | 'empty'
  | 'session'
  | 'create'
  | 'locked'
  | 'insert'
  | 'open'
  | 'imageRead'
  | 'imageType'
  | 'imageSize'
  | 'imageCount'
  | 'attachmentUnsupported'
  | 'unexpected'

/** Registering a mounted vault workspace lets note references open in it. */
export interface VaultRegistration {
  readonly surface: 'main' | 'sidebar'
  readonly openPath: (path: string) => void
  readonly isVisible: () => boolean
}
