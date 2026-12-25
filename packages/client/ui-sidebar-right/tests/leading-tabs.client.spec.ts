/**
 * Leading tab kinds anchor the front of each docked strip: opening, restoring,
 * and rearranging keep them ahead of other tabs without losing history.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LayoutState } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { dockPaneIds, findTabPane, getPane } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { createSidebarRightStore } from '../src/client/stores.ts'
import { pageAddress } from '../src/client/contract/seed.ts'

const SESSION = 's-leading'
const seed = () => ({ kind: 'guide', title: 'Start' })

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function storage() {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  })
  return values
}

function harness(leadingKinds: readonly string[] = ['vault']) {
  const leading = new Set(leadingKinds)
  const instance = createSidebarRightStore(seed, kind => leading.has(kind)).create()
  instance.actions.open(SESSION)
  const surface = () => {
    const held = instance.getSnapshot().bySession[SESSION]
    if (held === undefined) throw new Error('expected a surface')
    return held
  }
  const layout = (): LayoutState => surface().layout
  const entries = (): number => surface().history.entries.length
  const home = () => dockPaneIds(layout())[0]!
  const kinds = (): readonly string[] => getPane(layout(), home()).tabs.map(id => layout().tabs[id]?.kind ?? '?')
  const tabId = (kind: string) => {
    const found = getPane(layout(), home()).tabs.find(id => layout().tabs[id]?.kind === kind)
    if (found === undefined) throw new Error(`expected a ${kind} tab`)
    return found
  }
  const expand = (): void => { instance.actions.setExpanded(SESSION, true) }
  const openPage = (kind: string): void => {
    instance.actions.openContent(SESSION, { kind, contentId: pageAddress(kind), title: kind }, () => {})
  }
  return { instance, actions: instance.actions, surface, layout, entries, home, kinds, tabId, expand, openPage }
}

describe('leading tab kinds', () => {
  it('opens a leading page ahead of existing tabs as one reversible intent', () => {
    const h = harness()
    h.expand()
    h.openPage('files')
    expect(h.kinds()).toEqual(['guide', 'files'])
    h.openPage('vault')
    expect(h.kinds()).toEqual(['vault', 'guide', 'files'])
    expect(h.layout().tabs[getPane(h.layout(), h.home()).activeTabId!]?.kind).toBe('vault')
    const recorded = h.entries()

    h.actions.undo(SESSION)
    expect(h.kinds()).toEqual(['guide', 'files'])
    h.actions.redo(SESSION)
    expect(h.kinds()).toEqual(['vault', 'guide', 'files'])
    expect(h.entries()).toBe(recorded)
  })

  it('preserves the relative order of multiple leading tabs', () => {
    const h = harness(['vault', 'first'])
    h.expand()
    h.openPage('files')
    h.openPage('vault')
    h.openPage('first')
    expect(h.kinds()).toEqual(['vault', 'first', 'guide', 'files'])
  })

  it('keeps leading tabs first when another tab is placed before them', () => {
    const h = harness()
    h.expand()
    h.openPage('vault')
    h.openPage('files')
    const before = h.layout()
    const recorded = h.entries()

    h.actions.placeTab(SESSION, h.tabId('files'), h.home(), 0)

    expect(h.kinds()).toEqual(['vault', 'files', 'guide'])
    expect(h.entries()).toBe(recorded + 1)
    h.actions.undo(SESSION)
    expect(h.layout()).toEqual(before)
    h.actions.redo(SESSION)
    expect(h.kinds()).toEqual(['vault', 'files', 'guide'])
  })

  it('rejects a drag that would move a leading tab off the front', () => {
    const h = harness()
    h.expand()
    h.openPage('vault')
    h.openPage('files')
    const before = h.surface()
    const recorded = h.entries()

    // Caret after the last chip: the store refuses to move a leading tab, so
    // nothing changes and no history entry is recorded.
    h.actions.placeTab(SESSION, h.tabId('vault'), h.home(), 3)

    expect(h.surface()).toBe(before)
    expect(h.entries()).toBe(recorded)
  })

  it('refuses to move, float, or drop a leading tab', () => {
    const h = harness()
    h.expand()
    h.openPage('vault')
    h.openPage('files')
    h.actions.splitPane(SESSION)
    const second = dockPaneIds(h.layout())[1]
    if (second === undefined) throw new Error('expected a second pane')
    const before = h.surface()
    const recorded = h.entries()
    const vault = h.tabId('vault')

    h.actions.placeTab(SESSION, vault, second, 0)
    h.actions.floatTab(SESSION, vault, { x: 20, y: 30, width: 480, height: 320 })
    h.actions.dropTab(SESSION, vault, h.home(), 'right')

    expect(h.surface()).toBe(before)
    expect(h.entries()).toBe(recorded)
    expect(h.kinds()).toEqual(['vault', 'guide', 'files'])
  })

  it('orders leading tabs first in each docked pane', () => {
    const h = harness()
    h.expand()
    h.openPage('files')
    h.actions.splitPane(SESSION)
    h.openPage('vault')

    const panes = dockPaneIds(h.layout()).map(paneId =>
      getPane(h.layout(), paneId).tabs.map(id => h.layout().tabs[id]?.kind))
    expect(panes).toEqual([['guide', 'files'], ['vault', 'guide']])
  })

  it('puts a leading tab first when a floating panel docks back', () => {
    const h = harness()
    h.expand()
    h.openPage('files')
    h.actions.openContent(SESSION, {
      kind: 'vault', contentId: pageAddress('vault'), title: 'vault', destination: 'float',
    }, () => {})
    expect(h.kinds()).toEqual(['guide', 'files'])
    const vault = Object.values(h.layout().tabs).find(tab => tab.kind === 'vault')?.id
    if (vault === undefined) throw new Error('expected the floating vault tab')
    expect(h.layout().floats).toHaveLength(1)

    h.actions.unfloatPane(SESSION, findTabPane(h.layout(), vault).id)

    expect(h.kinds()).toEqual(['vault', 'guide', 'files'])
  })

  it('normalizes a saved layout whose leading tab was last', () => {
    storage()
    const old = createSidebarRightStore(seed).create(SESSION)
    old.actions.setExpanded(SESSION, true)
    old.actions.openContent(SESSION, { kind: 'files', contentId: pageAddress('files'), title: 'Files' }, () => {})
    old.actions.openContent(SESSION, { kind: 'vault', contentId: pageAddress('vault'), title: 'Vault' }, () => {})
    const saved = old.getSnapshot().bySession[SESSION]!.layout
    expect(getPane(saved, saved.activePaneId).tabs.map(id => saved.tabs[id]?.kind)).toEqual(['guide', 'files', 'vault'])

    const restored = createSidebarRightStore(seed, kind => kind === 'vault').create(SESSION).getSnapshot().bySession[SESSION]!

    expect(restored.history.entries).toEqual([])
    expect(getPane(restored.layout, restored.layout.activePaneId).tabs.map(id => restored.layout.tabs[id]?.kind))
      .toEqual(['vault', 'guide', 'files'])
  })

  it('leaves non-leading tabs in their opened order without a leading definition', () => {
    const h = harness([])
    h.expand()
    h.openPage('files')
    h.openPage('vault')
    expect(h.kinds()).toEqual(['guide', 'files', 'vault'])
  })
})
