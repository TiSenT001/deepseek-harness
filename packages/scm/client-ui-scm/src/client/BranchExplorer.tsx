/** Local and remote branch tree with per-branch contributor summaries. */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ScmBranch, ScmBranchPr, ScmCommit } from '@deepseek-ai/dsh-scm/types'
import {
  IconChevronDownOutlineRegular, IconChevronRightOutlineRegular, IconFolderCloseRegular, IconFolderOpenOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { authorColor, branchTreeRows } from './layout.ts'

/** Branch data the explorer needs from the graph's lane model. */
export interface BranchExplorerLane {
  readonly key: string
  readonly label: string
  readonly head: string
  readonly remote: boolean
  readonly current: boolean
  readonly branch: ScmBranch | null
  readonly ahead: number
  readonly behind: number
}

interface BranchExplorerProps extends PropsLocale<'scmPanel'> {
  readonly lanes: readonly BranchExplorerLane[]
  readonly commits: readonly ScmCommit[]
  readonly selectedKey: string | null
  readonly viewportKey: string | null
  readonly floating: boolean
  readonly prs: readonly ScmBranchPr[]
  readonly onSelect: (lane: BranchExplorerLane) => void
  readonly onMenu: (lane: BranchExplorerLane, point: { x: number; y: number }) => void
}

const TREE_ROW = 26
const FOLDER_ROW = 24
const COUNT_BADGE = {
  fontSize: 10,
  lineHeight: '14px',
  padding: '0 4px',
  borderRadius: 7,
  background: 'var(--dsw-alias-bg-layer-2)',
  color: 'var(--dsw-alias-label-secondary)',
} as const

/** Render the shared local/remote branch explorer. */
export function BranchExplorer({
  lanes, commits, selectedKey, viewportKey, floating, prs, onSelect, onMenu, t,
}: BranchExplorerProps): ReactNode {
  const [collapsedFolders, setCollapsedFolders] = useState<readonly string[]>([])
  const treeRef = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => branchTreeRows(
    lanes.map(lane => ({ key: lane.key, label: lane.label, remote: lane.remote })),
    collapsedFolders,
  ), [lanes, collapsedFolders])
  const laneByKey = useMemo(() => new Map(lanes.map(lane => [lane.key, lane])), [lanes])
  const commitById = useMemo(() => new Map(commits.map(commit => [commit.id, commit])), [commits])
  const authors = useMemo(() => new Map(lanes.map(lane => [lane.key, branchAuthors(lane.head, commitById)])), [lanes, commitById])

  useEffect(() => {
    if (selectedKey === null) return
    const lane = laneByKey.get(selectedKey)
    if (lane === undefined) return
    const scope = lane.remote ? 'remote' : 'local'
    const segments = lane.label.split('/')
    const parents = [
      `scope:${scope}`,
      ...segments.slice(0, -1).map((_, index) => `folder:${scope}:${segments.slice(0, index + 1).join('/')}`),
    ]
    setCollapsedFolders(previous => previous.some(id => parents.includes(id))
      ? previous.filter(id => !parents.includes(id))
      : previous)
  }, [selectedKey, laneByKey])
  useEffect(() => { scrollBranchIntoView(treeRef.current, selectedKey) }, [selectedKey, rows])
  useEffect(() => { scrollBranchIntoView(treeRef.current, viewportKey) }, [viewportKey, rows])

  return (
    <div
      ref={treeRef}
      data-branch-explorer
      data-branch-explorer-floating={floating ? 'true' : undefined}
      style={{
        width: 224,
        minWidth: 224,
        borderRight: '1px solid var(--dsw-alias-border-l1)',
        overflow: 'auto',
        paddingBottom: 8,
        ...(floating
          ? {
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            zIndex: 4,
            background: 'var(--dsw-alias-bg-layer-1)',
            boxShadow: '0 0 0 1px var(--dsw-alias-border-l1), 6px 0 18px color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent)',
          }
          : {}),
      }}
    >
      {rows.map((row) => {
        if (row.kind === 'folder') {
          return (
            <button
              key={row.id}
              type="button"
              data-branch-folder={row.id}
              aria-expanded={!row.collapsed}
              title={row.label}
              onClick={() =>{  setCollapsedFolders(previous => previous.includes(row.id)
                ? previous.filter(id => id !== row.id)
                : [...previous, row.id]) }}
              style={{
                display: 'flex', alignItems: 'center', gap: 4, width: '100%', height: FOLDER_ROW,
                boxSizing: 'border-box', margin: 0, padding: `0 6px 0 ${6 + row.depth * 11}px`,
                border: 'none', background: 'transparent',
                color: row.depth === 0 ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-label-primary)',
                cursor: 'pointer', textAlign: 'left', fontSize: row.depth === 0 ? 10 : 12,
                fontWeight: row.depth === 0 ? 600 : 500,
                letterSpacing: row.depth === 0 ? '0.06em' : undefined,
                textTransform: row.depth === 0 ? 'uppercase' : undefined,
              }}
            >
              {row.collapsed ? <IconChevronRightOutlineRegular size={11} /> : <IconChevronDownOutlineRegular size={11} />}
              {row.depth > 0 && (row.collapsed ? <IconFolderCloseRegular size={12} /> : <IconFolderOpenOutlineRegular size={12} />)}
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {row.depth === 0 ? t(row.remote ? 'branches.remote' : 'branches.local') : row.label}
              </span>
              <span style={COUNT_BADGE}>{row.count}</span>
            </button>
          )
        }
        const lane = laneByKey.get(row.key)
        if (lane === undefined) return null
        const short = row.label.slice(row.label.lastIndexOf('/') + 1)
        const contributors = authors.get(lane.key) ?? []
        const contributor = contributors[0]
        const contributorTitle = contributors.map(author => `${author.name} <${author.email}>`).join('\n')
        return (
          <button
            key={row.id}
            type="button"
            data-branch-row={row.key}
            data-viewport-lane={viewportKey === lane.key ? true : undefined}
            aria-current={selectedKey === lane.key}
            title={`${lane.label}\n${lane.branch?.subject ?? ''}\n${lane.branch?.author ?? ''}${lane.branch?.time ? ` · ${new Date(lane.branch.time).toLocaleString()}` : ''}`}
            onClick={() =>{  onSelect(lane) }}
            onContextMenu={(event) => {
              event.preventDefault()
              onMenu(lane, { x: event.clientX, y: event.clientY })
            }}
            style={{
              display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, width: '100%', height: TREE_ROW,
              boxSizing: 'border-box', margin: 0, padding: `3px 8px 3px ${8 + row.depth * 11}px`,
              border: 'none', borderRadius: 0,
              background: selectedKey === lane.key ? 'var(--dsw-alias-bg-layer-2)'
                : viewportKey === lane.key ? 'var(--dsw-alias-bg-layer-1)' : 'transparent',
              boxShadow: selectedKey === lane.key || viewportKey === lane.key
                ? 'inset 2px 0 0 var(--dsw-alias-brand-primary)' : undefined,
              color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', textAlign: 'left',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, height: 18 }}>
              {contributor !== undefined && (
                <span data-branch-authors={lane.key} title={contributorTitle} style={{ display: 'inline-flex', flex: 'none' }}>
                  <span data-branch-avatar style={{ width: 12, height: 12, borderRadius: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${authorColor(contributor.email)}`, background: 'var(--dsw-alias-bg-base)', color: authorColor(contributor.email), fontSize: 7 }}>
                    {initials(contributor.name)}
                  </span>
                </span>
              )}
              <span style={{ width: 8, height: 8, borderRadius: lane.remote ? 1 : 4, background: authorColor(lane.key), flex: 'none' }} />
              <span style={{
                flex: 1, minWidth: 0, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                fontWeight: lane.current ? 500 : 400,
              }}>
                {short}
              </span>
              {(() => {
                const pr = prs.find(item => item.branch === lane.branch?.name)
                return pr === undefined ? null : (
                  <span title={`#${pr.number} · ${pr.checks}`} style={{ fontSize: 9, color: prColor(pr.checks), flex: 'none' }}>
                    #{pr.number}
                  </span>
                )
              })()}
              {lane.current && <span style={{ fontSize: 9, padding: '0 3px', borderRadius: 3, background: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-bg-base)' }}>{t('branches.current')}</span>}
              {lane.branch?.merged === true && !lane.current && (
                <span style={{ fontSize: 9, color: 'var(--dsw-alias-label-secondary)', flex: 'none' }} title={lane.branch.mergedAt === null ? t('branches.merged') : `${t('branches.merged')} @ ${lane.branch.mergedAt.slice(0, 10)}`}>
                  {t('branches.merged')}
                </span>
              )}
              {lane.ahead > 0 && <span style={{ color: 'var(--dsw-alias-label-secondary)', fontSize: 11 }}>↑{lane.ahead}</span>}
              {lane.behind > 0 && <span style={{ color: 'var(--dsw-alias-label-secondary)', fontSize: 11 }}>↓{lane.behind}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

interface BranchAuthor {
  readonly name: string
  readonly email: string
  readonly time: number
  readonly count: number
}

/** Collect contributors reachable from one branch head within the loaded history. */
function branchAuthors(head: string, commitById: ReadonlyMap<string, ScmCommit>): readonly BranchAuthor[] {
  const visited = new Set<string>()
  const pending = [head]
  const byName = new Map<string, { name: string; email: string; time: number; count: number }>()
  while (pending.length > 0) {
    const id = pending.pop()
    if (id === undefined || visited.has(id)) continue
    visited.add(id)
    const commit = commitById.get(id)
    if (commit === undefined) continue
    pending.push(...commit.parents)
    const known = byName.get(commit.author)
    if (known === undefined) byName.set(commit.author, { name: commit.author, email: commit.email, time: commit.time, count: 1 })
    else {
      known.count += 1
      if (commit.time > known.time) {
        known.time = commit.time
        known.email = commit.email
      }
    }
  }
  return [...byName.values()].sort((left, right) => right.time - left.time || left.name.localeCompare(right.name))
}

/** Scroll one branch row without scrolling the surrounding conversation. */
function scrollBranchIntoView(tree: HTMLDivElement | null, key: string | null): void {
  if (tree === null || key === null) return
  const row = [...tree.querySelectorAll<HTMLElement>('[data-branch-row]')].find(element => element.dataset.branchRow === key)
  if (row === undefined) return
  const treeBox = tree.getBoundingClientRect()
  const rowBox = row.getBoundingClientRect()
  if (rowBox.top < treeBox.top) tree.scrollTop -= treeBox.top - rowBox.top
  else if (rowBox.bottom > treeBox.bottom) tree.scrollTop += rowBox.bottom - treeBox.bottom
}

/** Color of one change request badge. */
function prColor(checks: ScmBranchPr['checks']): string {
  if (checks === 'failure') return 'var(--dsw-alias-state-error-primary)'
  if (checks === 'success') return 'var(--dsw-alias-state-success-primary)'
  if (checks === 'pending') return 'var(--dsw-alias-state-warn-primary)'
  return 'var(--dsw-alias-brand-primary)'
}

/** Up to two letters identifying one contributor. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(part => part.length > 0)
  if (parts.length === 0) return '?'
  return parts.length === 1 ? (parts[0]?.slice(0, 1).toUpperCase() ?? '?') : `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase()
}
