/** 图谱工具栏：搜索、筛选收纳、布局收纳与缩放。 */
import { useState } from 'react'
import { GraphFilterMenu, type GraphFilterMenuProps } from './GraphFilterMenu.tsx'
import { GraphLayoutMenu } from './GraphLayoutMenu.tsx'
import { ClearIcon, ResetIcon, SearchIcon, ZoomInIcon, ZoomOutIcon } from './icons.tsx'
import type { GraphForces } from './layout/forces.ts'

/** 一条搜索命中。 */
export interface GraphSearchHit {
  id: string
  label: string
  type: string
}

export interface GraphToolbarProps {
  zoom: number
  query: string
  results: readonly GraphSearchHit[]
  searching: boolean
  /** 搜索请求失败。 */
  failed: boolean
  onQuery: (value: string) => void
  onPick: (id: string) => void
  filters: GraphFilterMenuProps
  forces: GraphForces
  onForces: (forces: GraphForces) => void
  onResetForces: () => void
  cluster: boolean
  onCluster: (cluster: boolean) => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetView: () => void
}

/**
 * 渲染图谱工具栏。
 * @param props - 搜索、筛选、布局与缩放回调
 * @returns 工具栏
 */
export function GraphToolbar(props: GraphToolbarProps): JSX.Element {
  const [focused, setFocused] = useState(false)
  const showResults = focused && props.query.trim().length > 0
  return (
    <div className="bc-graph-toolbar">
      <div className="bc-graph-search">
        <span className="bc-graph-search-icon" aria-hidden="true"><SearchIcon size={13} /></span>
        <input
          className="bc-graph-search-input"
          value={props.query}
          placeholder="搜索节点"
          aria-label="搜索节点"
          spellCheck={false}
          onChange={(event) => props.onQuery(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              props.onQuery('')
              setFocused(false)
              ;(event.currentTarget as HTMLInputElement).blur()
            }
          }}
        />
        {props.query.length > 0 && (
          <button
            type="button"
            className="bc-graph-search-clear"
            aria-label="清除搜索"
            onClick={() => props.onQuery('')}
          >
            <ClearIcon size={11} />
          </button>
        )}
        {showResults && (
          <div className="bc-graph-search-results" role="listbox" aria-label="搜索结果">
            {props.searching && <div className="bc-graph-search-empty">搜索中…</div>}
            {!props.searching && props.failed && <div className="bc-graph-search-empty">搜索失败</div>}
            {!props.searching && !props.failed && props.results.length === 0 && (
              <div className="bc-graph-search-empty">没有匹配的节点</div>
            )}
            {props.results.map((hit) => (
              <button
                key={hit.id}
                type="button"
                className="bc-graph-search-item"
                role="option"
                aria-selected={false}
                onPointerDown={(event) => {
                  // 输入框失焦会收起下拉，必须在这里选中。
                  event.preventDefault()
                  props.onPick(hit.id)
                  setFocused(false)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  props.onPick(hit.id)
                  setFocused(false)
                }}
              >
                <span className="bc-graph-search-label">{hit.label}</span>
                <span className="bc-graph-search-type">{hit.type}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <GraphFilterMenu {...props.filters} />
      <GraphLayoutMenu
        forces={props.forces}
        onChange={props.onForces}
        onReset={props.onResetForces}
        cluster={props.cluster}
        onCluster={props.onCluster}
      />
      <span className="bc-graph-toolbar-spacer" />
      <div className="bc-graph-zoom" role="group" aria-label="视图缩放">
        <span className="bc-graph-value">{props.zoom.toFixed(2)}×</span>
        <button type="button" className="bc-graph-icon-btn" aria-label="缩小" title="缩小" onClick={props.onZoomOut}>
          <ZoomOutIcon size={14} />
        </button>
        <button type="button" className="bc-graph-icon-btn" aria-label="放大" title="放大" onClick={props.onZoomIn}>
          <ZoomInIcon size={14} />
        </button>
        <button type="button" className="bc-graph-icon-btn" aria-label="重置视图" title="重置视图" onClick={props.onResetView}>
          <ResetIcon size={14} />
        </button>
      </div>
    </div>
  )
}
