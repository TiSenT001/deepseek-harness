import type { JSX } from 'react'
/**
 * Browser half: register the vault workspace as a global main panel and its
 * icon in the left sidebar rail. The page itself lives in `ui/VaultPage`.
 * @module dsh-obsidian-vault/client
 */
import { useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { BUILD_ID } from './build.ts'
import { createT, detectLang } from './i18n.ts'
import { createNoteTriggerSource } from './composer/note-trigger.ts'
import { VaultPage } from './ui/VaultPage.tsx'
import { VaultSidebar } from './ui/VaultSidebar.tsx'
import { requestMainPath } from './ui/vaultRequest.ts'
import { fetchPurClientSettings, PUR_SETTINGS_EVENT } from './api-vault.ts'

console.info('[obsidian-vault] build', BUILD_ID)

/** Services the browser half reads. */
export const inject: readonly string[] = ['slots']

/** Panel id shared by the rail entry and the main panel it selects. */
const PANEL_ID = 'obsidian'

/** Right Sidebar implementation identity and page kind. */
const RIGHT_TAB_ID = 'dsh-obsidian-vault'
const RIGHT_KIND = 'obsidian-vault'

/** Tab definition fields the right Sidebar registry consumes. */
interface SidebarRightTabDefinition {
  readonly id: string
  readonly kind: string
  readonly title: (address: string) => string
  readonly guide?: readonly { readonly id: string; readonly order: number; readonly title: () => string }[]
}

interface SidebarRightTabRegistry {
  register(definition: SidebarRightTabDefinition): () => void
}

interface SidebarRightService {
  openTab(kind: string, options?: { readonly params?: Record<string, never> }): void
}

interface LayoutService {
  /** `null` selects the Conversation panel. */
  selectPanel(panel: string | null): void
}

/** Observable right-Sidebar enablement shared by the page action and registration. */
interface SidebarFeatureState {
  enabled(): boolean
  subscribe(listener: () => void): () => void
  set(enabled: boolean): void
}

/** Create the shared enablement store, initially disabled. */
function createSidebarFeatureState(): SidebarFeatureState {
  let enabled = false
  const listeners = new Set<() => void>()
  return {
    enabled: () => enabled,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set: (next) => {
      if (next === enabled) return
      enabled = next
      for (const listener of listeners) listener()
    },
  }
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
  readonly sidebarRight?: SidebarRightService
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

/** Props for {@link VaultRoot}. */
interface VaultRootProps {
  readonly hasPicker: () => boolean
  readonly pickDirectory: () => Promise<string | null>
  readonly openSidebar: () => void
  readonly sidebarState: SidebarFeatureState
}

/**
 * Main-panel root that shows the Sidebar action only while the plugin setting
 * keeps the right-Sidebar tab registered.
 * @param props - page capabilities and shared Sidebar state.
 * @returns the vault page.
 */
function VaultRoot({ hasPicker, pickDirectory, openSidebar, sidebarState }: VaultRootProps): JSX.Element {
  const sidebarEnabled = useSyncExternalStore(sidebarState.subscribe, sidebarState.enabled)
  return <VaultPage hasPicker={hasPicker} pickDirectory={pickDirectory} onOpenSidebar={sidebarEnabled ? openSidebar : undefined} />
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
  const sidebarState = createSidebarFeatureState()
  const openSidebar = (): void => {
    if (!sidebarState.enabled()) return
    const service = ctx.get('sidebarRight') as SidebarRightService | undefined
    const layout = ctx.get('layout') as LayoutService | undefined
    // The right Sidebar is session-scoped; switching to the Conversation makes
    // the newly opened vault tab visible instead of queuing it off-screen.
    layout?.selectPanel(null)
    service?.openTab(RIGHT_KIND)
  }
  const page = (): JSX.Element => <VaultRoot hasPicker={hasPicker} pickDirectory={pickDirectory} openSidebar={openSidebar} sidebarState={sidebarState} />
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
      page as unknown as (props: never) => ReactNode,
    )),
    'obsidian-vault: page',
  )
  registerRightSidebar(ctx, sidebarState)
  installNoteTrigger(ctx)
}

/**
 * Register the `@笔记` composer source once the input-trigger service exists.
 * A composition without the conversation input surface simply never calls back.
 * @param ctx - Client plugin context.
 */
function installNoteTrigger(ctx: ClientContext): void {
  const register = (scope: ClientContext): void => {
    const service = scope.get('inputTriggers') as { registerSource?: (source: unknown) => () => void } | undefined
    if (service?.registerSource === undefined) return
    scope.effect(
      () => service.registerSource?.(createNoteTriggerSource()),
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
 * Register the compact vault page as a right Sidebar tab when the plugin
 * setting enables it. The tab type is added and removed dynamically so the
 * setting toggle takes effect without reloading DSH.
 * @param ctx - Client plugin context.
 * @param state - shared state read by the main-page action.
 */
function registerRightSidebar(ctx: ClientContext, state: SidebarFeatureState): void {
  const register = (scope: ClientContext): void => {
    const tabs = scope.sidebarRightTabs ?? (scope.get('sidebarRightTabs') as SidebarRightTabRegistry | undefined)
    if (tabs === undefined) return
    const label = (): string => createT(detectLang())('vault')
    const openMain = (path: string): void => {
      requestMainPath(path)
      const layout = scope.get('layout') as LayoutService | undefined
      layout?.selectPanel(PANEL_ID)
    }
    // Body and title seats are inert until a tab type exists; registering them
    // once keeps dynamic setting changes simple.
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register(
      { name: 'sidebar.right.pane.tab', key: RIGHT_TAB_ID },
      (() => <VaultSidebar onOpenMain={openMain} />) as unknown as (props: never) => ReactNode,
    )), 'obsidian-vault: right sidebar body')
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab.title', () => scope.slots.register(
      { name: 'sidebar.right.pane.tab.title', key: RIGHT_TAB_ID },
      (() => <span>{label()}</span>) as unknown as (props: never) => ReactNode,
    )), 'obsidian-vault: right sidebar title')
    let unregister: (() => void) | undefined
    let disposed = false
    let generation = 0
    const sync = (): void => {
      const current = ++generation
      void fetchPurClientSettings().then((settings) => {
        if (disposed || current !== generation) return
        const enabled = settings.showInSidebar === true
        state.set(enabled)
        if (enabled && unregister === undefined) {
          unregister = tabs.register({
            id: RIGHT_TAB_ID,
            kind: RIGHT_KIND,
            title: label,
            guide: [{ id: RIGHT_KIND, order: 30, title: label }],
          })
        } else if (!enabled && unregister !== undefined) {
          unregister()
          unregister = undefined
        }
      }).catch((error: unknown) => {
        console.warn('[obsidian-vault] sidebar setting unavailable', error)
      })
    }
    scope.effect(() => {
      sync()
      const onSettings = (): void => sync()
      window.addEventListener(PUR_SETTINGS_EVENT, onSettings)
      return () => {
        disposed = true
        window.removeEventListener(PUR_SETTINGS_EVENT, onSettings)
        unregister?.()
        unregister = undefined
        state.set(false)
      }
    }, 'obsidian-vault: right sidebar setting')
  }
  if (ctx.inject !== undefined) ctx.inject(['sidebarRightTabs'], register)
  else register(ctx)
}
