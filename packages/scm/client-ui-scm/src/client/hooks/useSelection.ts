/** Selection state of the version-control panel: commit, tab, lane, hover, and menus. */

import { useEffect, useState } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmCommitDetail } from '@deepseek-ai/dsh-scm/types'

/** Tabs the panel can show. */
export type ScmTab = 'pending' | 'incoming' | 'compare' | 'tags' | 'blame' | 'changesets' | 'shelves' | 'commit' | 'prs' | 'github'

/** One open context menu and the row it belongs to. */
export interface ScmMenuTarget {
  readonly x: number
  readonly y: number
  readonly kind: 'branch' | 'commit'
  readonly key: string
}

/** Everything the selection state depends on. */
export interface SelectionOptions {
  readonly loadCommit: (id: string, signal: AbortSignal) => Promise<RemoteResult<ScmCommitDetail>>
  readonly alive: MutableRefObject<boolean>
}

/** Selection state the panel reads and writes. */
export interface SelectionState {
  readonly selected: string | null
  readonly setSelected: Dispatch<SetStateAction<string | null>>
  readonly detail: ScmCommitDetail | null
  readonly setDetail: Dispatch<SetStateAction<ScmCommitDetail | null>>
  readonly tab: ScmTab
  readonly setTab: Dispatch<SetStateAction<ScmTab>>
  readonly laneKey: string | null
  readonly setLaneKey: Dispatch<SetStateAction<string | null>>
  readonly viewportLaneKey: string | null
  readonly setViewportLaneKey: Dispatch<SetStateAction<string | null>>
  readonly hoverHead: string | null
  readonly setHoverHead: Dispatch<SetStateAction<string | null>>
  readonly menu: ScmMenuTarget | null
  readonly setMenu: Dispatch<SetStateAction<ScmMenuTarget | null>>
  readonly tabMenuOpen: boolean
  readonly setTabMenuOpen: Dispatch<SetStateAction<boolean>>
  readonly branchMenuOpen: boolean
  readonly setBranchMenuOpen: Dispatch<SetStateAction<boolean>>
  readonly scopeMenuOpen: boolean
  readonly setScopeMenuOpen: Dispatch<SetStateAction<boolean>>
  readonly syncMenuOpen: 'pull' | 'push' | null
  readonly setSyncMenuOpen: Dispatch<SetStateAction<'pull' | 'push' | null>>
}

/**
 * Own the panel's selection state and load the selected commit's detail.
 * @param options - the commit loader and the panel's liveness ref.
 * @returns the selection state and its setters.
 */
export function useSelection(options: SelectionOptions): SelectionState {
  const { loadCommit, alive } = options
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<ScmCommitDetail | null>(null)
  const [tab, setTab] = useState<ScmTab>('pending')
  const [laneKey, setLaneKey] = useState<string | null>(null)
  const [viewportLaneKey, setViewportLaneKey] = useState<string | null>(null)
  const [hoverHead, setHoverHead] = useState<string | null>(null)
  const [menu, setMenu] = useState<ScmMenuTarget | null>(null)
  const [tabMenuOpen, setTabMenuOpen] = useState(false)
  const [branchMenuOpen, setBranchMenuOpen] = useState(false)
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false)
  const [syncMenuOpen, setSyncMenuOpen] = useState<'pull' | 'push' | null>(null)

  useEffect(() => {
    if (selected === null) {
      setDetail(null)
      return
    }
    const controller = new AbortController()
    void loadCommit(selected, controller.signal).then((result) => {
      if (!alive.current) return
      setDetail(result.ok ? result.value : null)
    })
    return () => { controller.abort() }
  }, [selected, loadCommit, alive])

  return {
    selected,
    setSelected,
    detail,
    setDetail,
    tab,
    setTab,
    laneKey,
    setLaneKey,
    viewportLaneKey,
    setViewportLaneKey,
    hoverHead,
    setHoverHead,
    menu,
    setMenu,
    tabMenuOpen,
    setTabMenuOpen,
    branchMenuOpen,
    setBranchMenuOpen,
    scopeMenuOpen,
    setScopeMenuOpen,
    syncMenuOpen,
    setSyncMenuOpen,
  }
}
