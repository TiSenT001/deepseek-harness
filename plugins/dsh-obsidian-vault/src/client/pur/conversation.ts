/**
 * The host-facing "add canvas images to conversation" capability the vault
 * workspace passes into the canvas pane. The pane only forwards selected image
 * elements and the menu mode; the workspace owns the DSH bridge, so the canvas
 * domain stays free of DSH dependencies and a popout window (no workspace)
 * sees none.
 * @module dsh-obsidian-vault/client/pur/conversation
 */
import type { PurImageElement } from '../../pur-kernel/index.ts'

/** Host capability handed to the Pur Studio pane by the vault workspace. */
export interface PurConversationAccess {
  /** Whether the DSH conversation services are available in this window. */
  readonly available: () => boolean
  /** Whether a visible current conversation exists. */
  readonly hasCurrent: () => boolean
  /** Whether the primary menu entry inserts directly into the current conversation. */
  readonly direct: () => boolean
  /** Add the selected canvas images to a conversation draft. */
  readonly addImages: (images: readonly PurImageElement[], mode: 'primary' | 'other') => void
}
