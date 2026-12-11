/** Graph toolbar: scope, lane and detail visibility, filtering, zoom, merge folding, orientation. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import { IconChevronDownOutlineRegular, IconPanelLeftOutlineRegular, IconSearchOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  IconScmFilter, IconScmMerge, IconScmTimelineColumn, IconScmTimelineRow, IconScmZoomIn, IconScmZoomOut,
} from '../icons.tsx'
import { ACTION, COUNT_BADGE, FILTER_INPUT, FILTER_WRAP, ICON_ACTION, MUTED, TOOLBAR } from '../styles.ts'
import { writePref } from '../prefs.ts'
import type { Translate } from '../translate.ts'
import { ZOOM_STEPS } from '../zoom.ts'

/** Which branches the graph plots. */
export type LaneScope = 'all' | 'local' | 'remote'

/** Everything the toolbar reads and writes; setters keep the panel's stored state. */
export interface GraphToolbarProps {
  readonly t: Translate
  readonly lanesCount: number
  readonly laneScope: LaneScope
  readonly setLaneScope: Dispatch<SetStateAction<LaneScope>>
  readonly scopeMenuOpen: boolean
  readonly setScopeMenuOpen: Dispatch<SetStateAction<boolean>>
  readonly floatingBranches: boolean
  readonly lanesOpen: boolean
  readonly setLanesOpen: Dispatch<SetStateAction<boolean>>
  readonly narrowBranchesOpen: boolean
  readonly setNarrowBranchesOpen: Dispatch<SetStateAction<boolean>>
  readonly detailOpen: boolean
  readonly setDetailOpen: Dispatch<SetStateAction<boolean>>
  readonly setDetailMax: Dispatch<SetStateAction<boolean>>
  readonly filter: string
  readonly setFilter: Dispatch<SetStateAction<string>>
  readonly zoomIndex: number
  readonly setZoomIndex: Dispatch<SetStateAction<number>>
  readonly zoom: number
  readonly hideMerges: boolean
  readonly setHideMerges: Dispatch<SetStateAction<boolean>>
  readonly hasMerges: boolean
  readonly vertical: boolean
  readonly setOrientation: Dispatch<SetStateAction<'horizontal' | 'vertical'>>
  readonly busy: boolean
  readonly setViewportLaneKey: (key: string | null) => void
  readonly setHoverHead: (id: string | null) => void
}

/**
 * Render the graph toolbar.
 * @param props - the toolbar's state, setters, and locale lookup.
 * @returns the toolbar.
 */
export function GraphToolbar(props: GraphToolbarProps): ReactNode {
  const {
    t, lanesCount, laneScope, setLaneScope, scopeMenuOpen, setScopeMenuOpen, floatingBranches,
    lanesOpen, setLanesOpen, narrowBranchesOpen, setNarrowBranchesOpen, detailOpen, setDetailOpen, setDetailMax,
    filter, setFilter, zoomIndex, setZoomIndex, zoom, hideMerges, setHideMerges, hasMerges, vertical,
    setOrientation, busy, setViewportLaneKey, setHoverHead,
  } = props
  return (
    <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
      <Menu
        open={scopeMenuOpen}
        portal
        anchor={(
          <button
            type="button"
            style={ACTION}
            title={t('lanes.scope')}
            onClick={() => { setScopeMenuOpen(value => !value) }}
          >
            <IconScmFilter size={13} />
            <span>{t(laneScope === 'local' ? 'lanes.local' : laneScope === 'remote' ? 'lanes.remote' : 'lanes.all')}</span>
            <span style={COUNT_BADGE}>{lanesCount}</span>
            <IconChevronDownOutlineRegular size={12} />
          </button>
        )}
        items={[
          { id: 'all', label: t('lanes.all') },
          { id: 'local', label: t('lanes.local') },
          { id: 'remote', label: t('lanes.remote') },
        ]}
        selectedId={laneScope}
        onSelect={(id) => {
          setScopeMenuOpen(false)
          setViewportLaneKey(null)
          setLaneScope(id === 'local' ? 'local' : id === 'remote' ? 'remote' : 'all')
        }}
        onClose={() => { setScopeMenuOpen(false) }}
        minWidthFromAnchor
      />
      <button
        type="button"
        style={ICON_ACTION}
        title={t('layout.lanes')}
        aria-label={t('layout.lanes')}
        aria-pressed={floatingBranches ? narrowBranchesOpen : lanesOpen}
        onClick={() => {
          setViewportLaneKey(null)
          if (floatingBranches) setNarrowBranchesOpen(value => !value)
          else setLanesOpen(value => !value)
        }}
      >
        <IconPanelLeftOutlineRegular size={14} />
      </button>
      <button
        type="button"
        style={ICON_ACTION}
        title={t('layout.detail')}
        aria-label={t('layout.detail')}
        aria-pressed={detailOpen}
        onClick={() => {
          if (detailOpen) setDetailMax(false)
          setDetailOpen(value => !value)
        }}
      >
        <span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}>
          <IconPanelLeftOutlineRegular size={14} />
        </span>
      </button>
      <span style={FILTER_WRAP}>
        <IconSearchOutlineRegular size={12} />
        <input
          value={filter}
          placeholder={t('branches.filter')}
          aria-label={t('branches.filter')}
          onChange={event => setFilter(event.target.value)}
          style={FILTER_INPUT}
        />
      </span>
      <button
        type="button"
        style={ICON_ACTION}
        title={t('layout.zoomOut')}
        aria-label={t('layout.zoomOut')}
        disabled={zoomIndex === 0}
        onClick={() => { setViewportLaneKey(null); setZoomIndex(index => Math.max(0, index - 1)) }}
      >
        <IconScmZoomOut size={13} />
      </button>
      <span style={{ ...MUTED, minWidth: 34, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
      <button
        type="button"
        style={ICON_ACTION}
        title={t('layout.zoomIn')}
        aria-label={t('layout.zoomIn')}
        disabled={zoomIndex === ZOOM_STEPS.length - 1}
        onClick={() => { setViewportLaneKey(null); setZoomIndex(index => Math.min(ZOOM_STEPS.length - 1, index + 1)) }}
      >
        <IconScmZoomIn size={13} />
      </button>
      {hasMerges && (
        <button
          type="button"
          data-hide-merges={hideMerges}
          style={{
            ...ICON_ACTION,
            borderColor: hideMerges ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l1)',
            color: hideMerges ? 'var(--dsw-alias-brand-primary)' : ICON_ACTION.color,
            background: hideMerges
              ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-2))'
              : ICON_ACTION.background,
          }}
          title={t(hideMerges ? 'graph.showMerges' : 'graph.hideMerges')}
          aria-label={t(hideMerges ? 'graph.showMerges' : 'graph.hideMerges')}
          aria-pressed={hideMerges}
          onClick={() => {
            setViewportLaneKey(null)
            setHoverHead(null)
            const next = !hideMerges
            writePref('dsh.scm.hideMerges', String(next))
            setHideMerges(next)
          }}
        >
          <IconScmMerge size={14} />
        </button>
      )}
      <span style={{ flex: 1 }} />
      <button
        type="button"
        style={ICON_ACTION}
        title={t(vertical ? 'layout.horizontal' : 'layout.vertical')}
        aria-label={t(vertical ? 'layout.horizontal' : 'layout.vertical')}
        onClick={() => { setViewportLaneKey(null); setHoverHead(null); setOrientation(vertical ? 'horizontal' : 'vertical') }}
      >
        {vertical ? <IconScmTimelineRow size={14} /> : <IconScmTimelineColumn size={14} />}
      </button>
      {busy && <span style={MUTED}>{t('loading')}</span>}
    </div>
  )
}
