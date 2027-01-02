/**
 * Menu item and action types shared by every context-menu scene. The registry
 * builds these; the renderer only renders them.
 * @module dsh-obsidian-vault/client/ui/menu/types
 */
import type { RailId } from '../kit/index.ts'
import type { IconName } from '../Icon.tsx'
import type { SplitDirection } from '../panes.ts'
import type { ConversationContentRequest } from '../../dsh/types.ts'

/** Host facts that decide how the add-to-conversation entries read. */
export interface ConversationMenuFacts {
  /** Whether the primary entry inserts directly into the visible current conversation. */
  readonly direct: boolean
  /** Whether a visible current conversation exists; a secondary entry picks another. */
  readonly hasCurrent: boolean
}

/** One command in a context menu. Items with `children` open a submenu. */
export interface MenuItem {
  readonly id: string
  readonly label: string
  readonly icon?: IconName
  readonly shortcut?: string
  readonly disabled?: boolean
  /** Destructive entries render in the danger colour and sit last. */
  readonly danger?: boolean
  /** Renders a check mark in the icon column. */
  readonly checked?: boolean
  readonly onSelect?: () => void
  readonly children?: readonly MenuItem[]
}

/** Items between two separators. */
export type MenuGroup = readonly MenuItem[]

/** What a menu action can ask the page to do. */
export interface MenuActions {
  readonly open: (path: string, options?: { readonly preview?: boolean; readonly newTab?: boolean }) => void
  readonly openGraph: (path: string) => void
  readonly createNote: (folder: string) => void
  readonly createFolder: (folder: string) => void
  /** Open the Markdown import dialog targeting one folder; `''` is the vault root. */
  readonly importMarkdown: (folder: string) => void
  readonly createTarget: (target: string) => void
  readonly rename: (path: string) => void
  readonly remove: (paths: readonly string[]) => void
  /** Move entries directly into `folder`; explorer drag/drop calls this. */
  readonly move: (paths: readonly string[], folder: string) => void
  /**
   * Ask for a target folder with a text prompt, then move entries into it.
   * `initial` pre-fills the prompt, normally the entries' current parent.
   */
  readonly promptMove: (paths: readonly string[], initial?: string) => void
  readonly copy: (text: string) => void
  readonly copyPaths: (paths: readonly string[]) => void
  readonly newTab: () => void
  readonly closeTab: (index: number) => void
  readonly closeOthers: (index: number) => void
  readonly closeAllTabs: () => void
  readonly pinTab: (index: number) => void
  /** Split the active pane, moving its active tab into a new one. */
  readonly splitPane: (direction: SplitDirection) => void
  /** Close the active pane; the last pane stays. */
  readonly closePane: () => void
  readonly reload: () => void
  readonly collapseTree: () => void
  readonly showGraph: () => void
  readonly toggleExplorer: () => void
  readonly toggleRail: () => void
  readonly quickSwitch: () => void
  readonly setRail: (rail: RailId) => void
  readonly filterTag: (tag: string) => void
  /** Add or remove one file's bookmark in `bookmarks.json`. */
  readonly toggleBookmark: (path: string) => void
  /** Open the current note's version history. */
  readonly openHistory: () => void
  /** Open the merge-notes dialog for the current note. */
  readonly openMerge: () => void
  /** Open the split-note dialog for the current note. */
  readonly openSplit: () => void
  /**
   * Put content into a DSH conversation draft using the primary entry's
   * behaviour: directly into the current conversation when the knowledge base
   * sits in the right Sidebar, otherwise through the target chooser.
   */
  readonly addToConversation: (request: ConversationContentRequest) => void
  /** Put content into a conversation chosen from the target chooser. */
  readonly addToOtherConversation: (request: ConversationContentRequest) => void
  /** DSH conversation availability facts; absent hides the conversation entries. */
  readonly conversation?: ConversationMenuFacts
}
