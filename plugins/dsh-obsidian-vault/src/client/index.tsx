import type { JSX } from 'react'
/**
 * Browser half: register the vault workspace as a global main panel and its
 * icon in the left sidebar rail. The page itself lives in `ui/VaultPage`.
 * @module dsh-obsidian-vault/client
 */
import type { ReactNode } from 'react'
import { BUILD_ID } from './build.ts'
import { createT, detectLang } from './i18n.ts'
import { createNoteTriggerSource } from './composer/note-trigger.ts'
import { createConversationBridge, type ConversationBridge } from './dsh/bridge.ts'
import { VaultPage } from './ui/VaultPage.tsx'
import { fetchPurClientSettings, PUR_SETTINGS_EVENT } from './api-vault.ts'
import { createSidebarPinController, type SidebarPinController, type SidebarPinService } from './sidebar-pin.ts'

console.info('[obsidian-vault] build', BUILD_ID)

/** Services the browser half reads. */
export const inject: readonly string[] = ['slots']

/** Panel id shared by the rail entry and the main panel it selects. */
const PANEL_ID = 'obsidian'

/** Right Sidebar implementation identity and page kind. */
const RIGHT_TAB_ID = 'dsh-obsidian-vault'
const RIGHT_KIND = 'obsidian-vault'

/** Delay between automatic opens while the right Sidebar has not adopted the Session's store yet. */
const PIN_RETRY_DELAY_MS = 50
/** Automatic open attempts per Session visit before the pin waits for the next visit. */
const PIN_RETRY_ATTEMPTS = 100

/** Tab definition fields the right Sidebar registry consumes. */
interface SidebarRightTabDefinition {
  readonly id: string
  readonly kind: string
  readonly title: (address: string) => string
  readonly leading?: boolean
  readonly guide?: readonly { readonly id: string; readonly order: number; readonly title: () => string }[]
}

interface SidebarRightTabRegistry {
  register(definition: SidebarRightTabDefinition): () => void
}

interface SlotRegistration {
  readonly name: string
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly label?: string | (() => string)
}

/** The slice of the Client context the registration needs. */
export interface ClientContext {
  readonly slots: {
    register(options: SlotRegistration, component: (props: never) => ReactNode): () => void
    /** Wait for the slot's declaration before contributing into it. */
    inject(name: string, callback: () => () => void): () => void
  }
  effect(callback: () => (() => void) | void, label?: string): () => void
  get(name: string): unknown
  readonly sidebarRightTabs?: SidebarRightTabRegistry
  /** The right Sidebar navigation face; the pin opens and expands the vault tab through it. */
  readonly sidebarRight?: SidebarPinService
  /**
   * Run `callback` once the named services exist, waiting for late providers.
   * @param deps - service names to wait for.
   * @param callback - the scope that owns the contribution.
   */
  inject?(deps: readonly string[], callback: (scope: ClientContext) => void): unknown
}

/** The directory-picker Remote result, as the gateway shapes it. */
type PickResult =
  | { readonly ok: true; readonly value: string | null }
  | { readonly ok: false; readonly error: { readonly message: string } }

interface DirectoryPickerLike {
  pick(): Promise<PickResult>
}

/**
 * Read the picker Remote at call time. The gateway mounts its `remote.*`
 * namespaces after this plugin applies, so resolving in `apply` would always
 * miss; a composition without the picker keeps resolving to `undefined`.
 * @param ctx - Client plugin context.
 */
function pickerOf(ctx: ClientContext): DirectoryPickerLike | undefined {
  return ctx.get('remote:directoryPicker') as DirectoryPickerLike | undefined
}

/**
 * Register the panel entry and its page. Both contributions wait for their
 * slot declaration, so activation order against `ui-sidebar` and `ui-layout`
 * does not matter.
 * @param ctx - Client plugin context.
 */
export function apply(ctx: ClientContext): void {
  const hasPicker = (): boolean => pickerOf(ctx) !== undefined
  const pickDirectory = async (): Promise<string | null> => {
    const picker = pickerOf(ctx)
    if (picker === undefined) throw new Error('directory picker unavailable')
    const result = await picker.pick()
    if (!result.ok) throw new Error(result.error.message)
    return result.value
  }
  const conversation = createConversationBridge({
    getService: name => ctx.get(name),
    t: () => createT(detectLang()),
    panelId: PANEL_ID,
  })
  const page = (surface: 'main' | 'sidebar') => (): JSX.Element => (
    <VaultPage
      hasPicker={hasPicker}
      pickDirectory={pickDirectory}
      surface={surface}
      conversation={conversation}
    />
  )
  ctx.effect(
    () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist',
      id: PANEL_ID,
      order: 20,
      label: () => createT(detectLang())('panel'),
    }, VaultIcon as unknown as (props: never) => ReactNode)),
    'obsidian-vault: panel entry',
  )
  ctx.effect(
    () => ctx.slots.inject('main', () => ctx.slots.register(
      { name: 'main', key: PANEL_ID },
      page('main') as unknown as (props: never) => ReactNode,
    )),
    'obsidian-vault: page',
  )
  registerRightSidebar(ctx, page)
  installNoteTrigger(ctx, conversation)
}

/**
 * Register the `@笔记` composer source once the input-trigger service exists.
 * A composition without the conversation input surface simply never calls back.
 * @param ctx - Client plugin context.
 * @param conversation - bridge that opens a clicked note in the vault workspace.
 */
function installNoteTrigger(ctx: ClientContext, conversation: ConversationBridge): void {
  const register = (scope: ClientContext): void => {
    const service = scope.get('inputTriggers') as { registerSource?: (source: unknown) => () => void } | undefined
    if (service?.registerSource === undefined) return
    scope.effect(
      () => service.registerSource?.(createNoteTriggerSource({
        openReference: ref => conversation.openNote(ref),
      })),
      'obsidian-vault: @ note source',
    )
  }
  if (ctx.inject !== undefined) {
    ctx.inject(['inputTriggers'], register)
    return
  }
  register(ctx)
}

/**
 * The rail glyph: a lined notebook.
 * @param props - requested square edge in pixels.
 */
function VaultIcon({ size = 16 }: { readonly size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3" y="1.5" width="10" height="13" rx="1.6" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5.5 5h5M5.5 7.5h5M5.5 10h3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Register the full vault workspace as a right Sidebar tab when the plugin
 * setting enables it. The tab type is added and removed dynamically so the
 * setting toggle takes effect without reloading DSH.
 * @param ctx - Client plugin context.
 * @param page - the same workspace component used by the main panel.
 */
function registerRightSidebar(ctx: ClientContext, page: (surface: 'main' | 'sidebar') => () => JSX.Element): void {
  const register = (scope: ClientContext): void => {
    const tabs = scope.sidebarRightTabs ?? (scope.get('sidebarRightTabs') as SidebarRightTabRegistry | undefined)
    if (tabs === undefined) return
    const sidebarRight = scope.sidebarRight ?? (scope.get('sidebarRight') as SidebarPinService | undefined)
    const label = (): string => createT(detectLang())('vault')
    // Body and title seats are inert until a tab type exists; registering them
    // once keeps dynamic setting changes simple.
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register(
      { name: 'sidebar.right.pane.tab', key: RIGHT_TAB_ID },
      page('sidebar') as unknown as (props: never) => ReactNode,
    )), 'obsidian-vault: right sidebar body')
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab.title', () => scope.slots.register(
      { name: 'sidebar.right.pane.tab.title', key: RIGHT_TAB_ID },
      (() => <span>{label()}</span>) as unknown as (props: never) => ReactNode,
    )), 'obsidian-vault: right sidebar title')
    let unregister: (() => void) | undefined
    let pin: SidebarPinController | undefined
    let disposed = false
    let generation = 0
    const sync = (): void => {
      const current = ++generation
      void fetchPurClientSettings().then((settings) => {
        if (disposed || current !== generation) return
        const enabled = settings.showInSidebar === true
        if (enabled) {
          if (unregister === undefined) {
            unregister = tabs.register({
              id: RIGHT_TAB_ID,
              kind: RIGHT_KIND,
              title: label,
              // The vault is the stable anchor of the right Sidebar strip: keep
              // it ahead of file and tool tabs that open, restore, or are dragged.
              leading: true,
              guide: [{ id: RIGHT_KIND, order: 30, title: label }],
            })
          }
          pin?.setEnabled(true)
        } else {
          pin?.setEnabled(false)
          if (unregister !== undefined) {
            unregister()
            unregister = undefined
          }
        }
      }).catch((error: unknown) => {
        console.warn('[obsidian-vault] sidebar setting unavailable', error)
      })
    }
    scope.effect(() => {
      if (sidebarRight !== undefined) {
        pin = createSidebarPinController({
          kind: RIGHT_KIND,
          service: sidebarRight,
          retry: { delayMs: PIN_RETRY_DELAY_MS, maxAttempts: PIN_RETRY_ATTEMPTS },
          onError: (error) => { console.warn('[obsidian-vault] right sidebar auto-open failed', error) },
        })
      }
      sync()
      const onSettings = (): void => sync()
      window.addEventListener(PUR_SETTINGS_EVENT, onSettings)
      return () => {
        disposed = true
        window.removeEventListener(PUR_SETTINGS_EVENT, onSettings)
        pin?.dispose()
        pin = undefined
        unregister?.()
        unregister = undefined
      }
    }, 'obsidian-vault: right sidebar setting')
  }
  if (ctx.inject !== undefined) ctx.inject(['sidebarRightTabs', 'sidebarRight'], register)
  else register(ctx)
}
