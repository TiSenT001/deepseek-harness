// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmCommit, ScmCommitDetail, ScmOperation, ScmSnapshot } from '@deepseek-ai/dsh-scm/types'
import type { GlobalStandardProps, SessionStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ScmView } from '../src/client/ScmView.tsx'
import { en } from '../src/client/locales.ts'

type ViewProps = Parameters<typeof ScmView>[0]

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const C = 'c'.repeat(40)
const M = 'd'.repeat(40)
const P = 'e'.repeat(40)
const messages: Readonly<Record<string, string>> = en
const t: ViewProps['t'] = (key, params) => Object.entries(params ?? {})
  .reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), messages[key] ?? key)

function ok<T>(value: T): RemoteResult<T> {
  return { ok: true, value }
}

function commit(id: string, parents: readonly string[], subject: string): ScmCommit {
  return { id, short: id.slice(0, 7), parents, author: 'Ada', email: 'ada@example.com', time: 1_700_000_000, subject, refs: [] }
}

function snapshot(upstream: string | null = 'origin/main'): ScmSnapshot {
  return {
    ok: true,
    repo: {
      root: '/repo', name: 'repo', remote: 'https://example.com/repo.git', branch: 'main', detached: false,
      upstream, ahead: 1, behind: 1, head: A, state: 'idle',
    },
    branches: [
      { name: 'main', remote: false, head: A, current: true, upstream, ahead: 1, behind: 1, author: 'Ada', time: 1_700_000_000, subject: 'Main tip', merged: true, mergedAt: null },
      { name: 'feature', remote: false, head: B, current: false, upstream: null, ahead: 0, behind: 0, author: 'Ben', time: 1_699_999_000, subject: 'Feature tip', merged: false, mergedAt: null },
      { name: 'origin/main', remote: true, head: A, current: false, upstream: null, ahead: 0, behind: 0, author: 'Ada', time: 1_700_000_000, subject: 'Main tip', merged: true, mergedAt: null },
      { name: 'fork/feature', remote: true, head: C, current: false, upstream: null, ahead: 0, behind: 0, author: 'Cyn', time: 1_699_998_000, subject: 'Fork tip', merged: false, mergedAt: null },
      { name: 'origin/release', remote: true, head: C, current: false, upstream: null, ahead: 0, behind: 0, author: 'Cyn', time: 1_699_998_000, subject: 'Release tip', merged: false, mergedAt: null },
    ],
    commits: [commit(M, [A, B], 'Merge feature'), commit(A, [P], 'Main tip'), commit(B, [P], 'Feature tip'), commit(C, [P], 'Remote tip'), commit(P, [], 'Root')],
    status: { staged: 0, modified: 0, untracked: 0, conflicts: 0 },
    changes: [], conflicts: [], incoming: [], truncated: false,
  }
}

const DETAIL: ScmCommitDetail = {
  id: A, short: A.slice(0, 7), author: 'Ada', email: 'ada@example.com', time: 1_700_000_000_000,
  subject: 'Main tip', body: '', parents: [P], files: [{ path: 'src/a.ts', additions: 2, deletions: 2 }],
  patch: [
    'diff --git a/src/a.ts b/src/a.ts',
    '@@ -1,1 +1,1 @@',
    '-old',
    '+new',
    '@@ -8,1 +8,1 @@',
    '-before',
    '+after',
  ].join('\n'),
  patchTruncated: false,
}

const OPERATION: ScmOperation = { ok: true, code: 'pushed', message: 'Done', output: '', conflicts: [] }
const scrollIntoView = vi.fn()
const frameworkUnused = (): never => { throw new Error('This view does not consume framework hooks') }
const standard: GlobalStandardProps & SessionStandardProps = {
  sessionId: 's-scm-view' as SessionId,
  useSession: frameworkUnused,
  useProjection: frameworkUnused,
  useAccess: () => true,
  usePanelInfo: frameworkUnused,
  useRemoteAccess: () => true,
  useSessionAccess: () => true,
  useWorkspaceAccess: () => true,
  useSessions: frameworkUnused,
  useSessionStatus: frameworkUnused,
  useSessionRetainInfo: frameworkUnused,
  useResource: frameworkUnused,
  useWorkspaces: frameworkUnused,
  useDocumentPortal: frameworkUnused,
  useDocumentViewport: frameworkUnused,
  useTheme: frameworkUnused,
  useMediaQuery: frameworkUnused,
  useMobile: frameworkUnused,
  useContextMenu: frameworkUnused,
  useConversation: frameworkUnused,
  useInput: frameworkUnused,
  useChat: frameworkUnused,
  useTrajectory: frameworkUnused,
  inputActions: {
    insertQuote: () => false,
    captureInsertion: frameworkUnused,
    insertText: frameworkUnused,
    setDraft: frameworkUnused,
    persistDraft: frameworkUnused,
    addAttachments: frameworkUnused,
    removeAttachment: frameworkUnused,
    pruneAttachments: frameworkUnused,
    submit: frameworkUnused,
  },
}

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

function mount(repoSnapshot = snapshot()) {
  const write = vi.fn<ViewProps['act']>(async () => ok(OPERATION))
  const unused = vi.fn()
  const props: ViewProps = {
    ...standard,
    inspectCall: undefined,
    inspectRequest: undefined,
    viewRequest: null,
    openView: () => {},
    completeViewRequest: () => {},
    load: vi.fn(async () => ok(repoSnapshot)),
    loadCommit: vi.fn(async () => ok(DETAIL)),
    preview: unused,
    previewInto: unused,
    fileDiff: unused,
    incoming: unused,
    incomingDiff: unused,
    compare: unused,
    compareFile: unused,
    tags: unused,
    blame: unused,
    shelves: unused,
    shelve: unused,
    unshelve: unused,
    removeShelf: unused,
    pullRequests: vi.fn(async () => ok([])),
    githubStatus: vi.fn(async () => ok({ available: false, signedIn: false, accounts: [] })),
    githubLogin: unused,
    githubRepos: unused,
    cloneRepo: unused,
    searchCommits: unused,
    fileHistory: unused,
    reviewComments: vi.fn(async () => ok([])),
    addReviewComment: unused,
    deleteReviewComment: unused,
    publishReview: unused,
    workspaces: unused,
    switchWorkspace: unused,
    act: write,
    t,
  }
  const view = render(<ScmView {...props} />)
  return { view, write }
}

async function graphReady(): Promise<void> {
  await waitFor(() =>{  expect(document.querySelector('[data-commit-graph]')).not.toBeNull() })
}

describe('ScmView branch and node actions', () => {
  it('omits operations that target the current local branch itself', async () => {
    mount()
    await graphReady()
    fireEvent.contextMenu(document.querySelector('[data-branch-row="local:main"]')!)
    const menu = screen.getByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual([
      en['menu.pushBranch'],
      en['branches.branchFrom'],
      en['menu.tagAtTip'],
      en['branches.compare'],
    ])
    expect(within(menu).getAllByRole('separator')).toHaveLength(1)
  })

  it('keeps the full operation set on another local branch', async () => {
    mount()
    await graphReady()
    fireEvent.contextMenu(document.querySelector('[data-branch-row="local:feature"]')!)
    const menu = screen.getByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual([
      en['toolbar.checkout'],
      en['toolbar.merge'],
      en['branches.mergeInto'],
      en['branches.rebase'],
      en['menu.pushBranch'],
      en['branches.branchFrom'],
      en['menu.tagAtTip'],
      en['branches.rename'],
      en['branches.compare'],
      en['toolbar.delete'],
    ])
    expect(within(menu).getAllByRole('separator')).toHaveLength(2)
  })

  it('reuses branch actions at a branch-head node without repeating equivalent commit actions', async () => {
    mount()
    await graphReady()
    const head = document.querySelector(`[data-branch-head="${A}"]`)
    expect(head).not.toBeNull()
    fireEvent.contextMenu(head!)
    const menu = screen.getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: en['menu.checkoutHere'] })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: en['branches.pullFrom'] })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: en['branches.pushTo'] })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: en['detail.compareHere'] })).toBeTruthy()
    expect(within(menu).queryByRole('menuitem', { name: en['detail.mergeHere'] })).toBeNull()
    expect(within(menu).getAllByRole('menuitem', { name: en['toolbar.merge'] })).toHaveLength(1)
    expect(within(menu).getAllByRole('menuitem', { name: en['branches.rebase'] })).toHaveLength(1)
    expect(within(menu).queryByRole('menuitem', { name: en['toolbar.checkout'] })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: en['branches.mergeInto'] })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: en['branches.rename'] })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: en['toolbar.delete'] })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: en['detail.branchHere'] })).toBeNull()
    expect(within(menu).getByRole('menuitem', { name: en['branches.branchFrom'] })).toBeTruthy()
    expect(within(menu).queryByRole('menuitem', { name: en['tags.create'] })).toBeNull()
    expect(within(menu).getByRole('menuitem', { name: en['menu.tagAtTip'] })).toBeTruthy()
    expect(within(menu).getByText('origin/main')).toBeTruthy()
  })

  it('shows the merge filter activation state and hides merge nodes', async () => {
    mount()
    await graphReady()
    expect(document.querySelector('[data-merge]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en['graph.hideMerges'] }))
    const active = screen.getByRole('button', { name: en['graph.showMerges'] })
    expect(active.getAttribute('aria-pressed')).toBe('true')
    expect(active.getAttribute('data-hide-merges')).toBe('true')
    expect(document.querySelector('[data-merge]')).toBeNull()
    fireEvent.click(active)
    expect(screen.getByRole('button', { name: en['graph.hideMerges'] }).getAttribute('aria-pressed')).toBe('false')
    expect(document.querySelector('[data-merge]')).not.toBeNull()
  })
})

describe('ScmView graph navigation', () => {
  it('centers a selected branch head in horizontal and vertical orientations', async () => {
    mount()
    await graphReady()
    const graph = document.querySelector<HTMLDivElement>('[data-commit-graph]')
    expect(graph).not.toBeNull()
    if (graph === null) return
    const scrollTo = vi.fn()
    Object.defineProperties(graph, {
      clientWidth: { configurable: true, value: 400 },
      clientHeight: { configurable: true, value: 240 },
      scrollTo: { configurable: true, writable: true, value: scrollTo },
    })

    const feature = document.querySelector('[data-branch-row="local:feature"]')
    fireEvent.click(feature!)
    const horizontalTip = document.querySelector(`[data-branch-head="${B}"] circle`)
    const horizontalX = Number(horizontalTip?.getAttribute('cx'))
    const horizontalY = Number(horizontalTip?.getAttribute('cy'))
    expect(scrollTo).toHaveBeenLastCalledWith({
      left: Math.max(0, horizontalX - 200),
      top: Math.max(0, horizontalY - 120),
      behavior: 'smooth',
    })
    expect(feature?.getAttribute('aria-current')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: en['layout.vertical'] }))
    scrollTo.mockClear()
    fireEvent.click(document.querySelector('[data-vertical-lane-label="remote:origin/release"]')!)
    const verticalTitle = [...document.querySelectorAll('[data-commit-graph] title')]
      .find(title => title.textContent?.startsWith(`${C.slice(0, 7)} Remote tip`))
    const verticalTip = verticalTitle?.parentElement?.querySelector('circle')
    const verticalX = Number(verticalTip?.getAttribute('cx'))
    const verticalY = Number(verticalTip?.getAttribute('cy'))
    expect(scrollTo).toHaveBeenLastCalledWith({
      left: Math.max(0, verticalX - 200),
      top: Math.max(0, verticalY - 120),
      behavior: 'smooth',
    })
    expect(document.querySelector('[data-branch-row="remote:origin/release"]')?.getAttribute('aria-current')).toBe('true')
  })

  it('keeps fixed branch and date axes synchronized with graph scrolling', async () => {
    mount()
    await graphReady()
    const graph = document.querySelector<HTMLDivElement>('[data-commit-graph]')
    expect(graph).not.toBeNull()
    if (graph === null) return

    graph.scrollLeft = 140
    graph.scrollTop = 80
    fireEvent.scroll(graph)
    expect(document.querySelector<HTMLElement>('[data-horizontal-date-axis] > div')?.style.transform).toBe('translateX(-140px)')
    expect(document.querySelector<HTMLElement>('[data-horizontal-lane-labels] > div')?.style.transform).toBe('translateY(-80px)')

    fireEvent.click(screen.getByRole('button', { name: en['layout.vertical'] }))
    expect(document.querySelectorAll('[data-vertical-date-axis] [data-date-band]').length).toBeGreaterThan(0)
    expect(document.querySelector('[data-commit-graph] svg > text[text-anchor="end"]')).toBeNull()
    graph.scrollLeft = 160
    graph.scrollTop = 220
    fireEvent.scroll(graph)
    expect(document.querySelector<HTMLElement>('[data-vertical-lane-header] > div')?.style.transform).toBe('translateX(-160px)')
    expect(document.querySelector<HTMLElement>('[data-vertical-date-axis] > div')?.style.transform).toBe('translateY(-220px)')
  })
})

describe('ScmView compact branch chrome', () => {
  it('places one contributor avatar before the branch name without a second author row', async () => {
    mount()
    await graphReady()
    const rows = [...document.querySelectorAll('[data-branch-row]')]
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.querySelectorAll('[data-branch-avatar]')).toHaveLength(1)

    const main = document.querySelector('[data-branch-row="local:main"]')
    expect(main).not.toBeNull()
    if (main === null) return
    const authors = main.querySelector('[data-branch-authors]')
    const name = within(main as HTMLElement).getByText('main')
    expect(authors?.parentElement).toBe(name.parentElement)
    expect((authors?.compareDocumentPosition(name) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(main.textContent).not.toContain('Ada')
  })

  it('uses the same compact chip dimensions in horizontal and vertical orientations', async () => {
    mount()
    await graphReady()
    const horizontal = document.querySelector<HTMLElement>('[data-horizontal-lane-label="local:main"]')
    expect(horizontal?.style.width).toBe('156px')
    expect(horizontal?.style.height).toBe('22px')

    fireEvent.click(screen.getByRole('button', { name: en['layout.vertical'] }))
    const vertical = document.querySelector('[data-vertical-lane-label="local:main"] rect')
    expect(vertical?.getAttribute('width')).toBe('22')
    expect(vertical?.getAttribute('height')).toBe('156')
  })

  it('ends every commit edge with an axis-aligned segment in both orientations', async () => {
    mount()
    await graphReady()
    for (const vertical of [false, true]) {
      if (vertical) fireEvent.click(screen.getByRole('button', { name: en['layout.vertical'] }))
      const edges = [...document.querySelectorAll('[data-graph-edge]')]
      expect(edges.length).toBeGreaterThan(0)
      for (const edge of edges) {
        const match = edge.getAttribute('d')?.match(/ (-?[\d.]+) (-?[\d.]+) L (-?[\d.]+) (-?[\d.]+)$/)
        expect(match).not.toBeNull()
        if (match == null) continue
        if (vertical) expect(Number(match[3])).toBe(Number(match[1]))
        else expect(Number(match[4])).toBe(Number(match[2]))
      }
    }
  })
})

describe('ScmView explicit synchronization', () => {
  it('opens a source picker when pull has no upstream and sends the selected source', async () => {
    const { write } = mount(snapshot(null))
    await graphReady()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${en['toolbar.pull']}\\d+↓$`) }))
    const picker = document.querySelector('[data-sync-target="pull"]')
    expect(picker).not.toBeNull()
    const select = within(picker as HTMLElement).getByRole('combobox', { name: en['sync.pullSource'] })
    fireEvent.change(select, { target: { value: 'fork/feature' } })
    fireEvent.click(within(picker as HTMLElement).getByRole('button', { name: en['toolbar.pull'] }))
    expect(screen.getByText(t('confirm.pullSelected', { upstream: 'fork/feature', branch: 'main' }))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['toolbar.confirm'] }))
    await waitFor(() =>{  expect(write).toHaveBeenCalledWith({ kind: 'pull', source: 'fork/feature' }, expect.any(AbortSignal)) })
  })

  it('pushes commits to a chosen remote branch and explains that working-tree changes stay local', async () => {
    const dirty: ScmSnapshot = {
      ...snapshot(),
      status: { staged: 0, modified: 1, untracked: 0, conflicts: 0 },
      changes: [{ path: 'src/a.ts', status: 'modified', staged: false, unstaged: true, from: null }],
    }
    const { write } = mount(dirty)
    await graphReady()
    fireEvent.click(screen.getByRole('button', { name: en['sync.pushOptions'] }))
    fireEvent.click(screen.getByRole('menuitem', { name: en['sync.choosePush'] }))
    const picker = document.querySelector('[data-sync-target="push"]')
    expect(picker).not.toBeNull()
    const select = within(picker as HTMLElement).getByRole('combobox', { name: en['sync.pushTarget'] })
    fireEvent.change(select, { target: { value: 'origin/release' } })
    fireEvent.click(within(picker as HTMLElement).getByRole('button', { name: en['toolbar.push'] }))
    expect(screen.getByText(t('confirm.pushTarget', { upstream: 'origin/release', branch: 'main' }))).toBeTruthy()
    expect(screen.getByText(en['confirm.pushCommittedOnly'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['toolbar.confirm'] }))
    await waitFor(() =>{  expect(write).toHaveBeenCalledWith({ kind: 'push', target: 'origin/release' }, expect.any(AbortSignal)) })
  })
})

describe('ScmView patch navigation', () => {
  it('expands a collapsed patch before jumping to its first hunk', async () => {
    localStorage.setItem('dsh.scm.section.patch', 'false')
    mount()
    await graphReady()
    fireEvent.click(document.querySelector(`[data-branch-head="${A}"]`)!)
    await screen.findByText(DETAIL.subject)
    expect(document.querySelector('[data-hunk]')).toBeNull()

    const next = screen.getByRole('button', { name: en['nav.nextChange'] })
    const root = next.parentElement?.parentElement
    if (root == null) throw new Error('Missing detail scroll container')
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: vi.fn() })
    const visited: Element[] = []
    scrollIntoView.mockImplementation(function (this: Element) { visited.push(this) })
    fireEvent.click(next)

    const hunks = [...document.querySelectorAll('[data-hunk]')]
    expect(hunks).toHaveLength(2)
    expect(localStorage.getItem('dsh.scm.section.patch')).toBe('true')
    expect(visited).toEqual([hunks[0]])
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' })
  })

  it('navigates forward, backward, and across both ends without waiting for scroll animation', async () => {
    localStorage.setItem('dsh.scm.section.patch', 'true')
    mount()
    await graphReady()
    fireEvent.click(document.querySelector(`[data-branch-head="${A}"]`)!)
    await screen.findByText(DETAIL.subject)

    const next = screen.getByRole('button', { name: en['nav.nextChange'] })
    const previous = screen.getByRole('button', { name: en['nav.prevChange'] })
    const hunks = [...document.querySelectorAll('[data-hunk]')]
    expect(hunks).toHaveLength(2)
    const toolbar = next.parentElement
    const root = toolbar?.parentElement
    const patch = hunks[0]?.parentElement
    if (toolbar === null || root == null || patch == null) throw new Error('Missing detail navigation geometry')
    vi.spyOn(toolbar, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 60, 300, 40))
    let tops = [300, 500]
    let patchTop = 280
    let scrollTop = 0
    vi.spyOn(patch, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, patchTop, 300, 280))
    hunks.forEach((hunk, index) => {
      vi.spyOn(hunk, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, tops[index] ?? 0, 300, 20))
    })
    const alignments: ScrollToOptions[] = []
    Object.defineProperties(root, {
      scrollTop: { configurable: true, get: () => scrollTop },
      scrollTo: {
        configurable: true,
        value: (options: ScrollToOptions) => {
          alignments.push(options)
          const value = Math.min(18, options.top ?? scrollTop)
          const delta = value - scrollTop
          tops = tops.map(top => top - delta)
          patchTop -= delta
          scrollTop = value
        },
      },
    })
    const visited: Element[] = []
    scrollIntoView.mockImplementation(function (this: Element) {
      visited.push(this)
      const index = hunks.indexOf(this)
      const delta = (tops[index] ?? patchTop) - patchTop
      tops = tops.map(top => top - delta)
    })

    fireEvent.click(next)
    fireEvent.click(next)
    fireEvent.click(previous)
    fireEvent.click(previous)
    fireEvent.click(next)

    expect(visited).toEqual([hunks[0], hunks[1], hunks[0], hunks[1], hunks[0]])
    expect(hunks[0]?.getBoundingClientRect().top).toBe(patchTop)
    expect(scrollTop).toBe(18)
    expect(alignments).toHaveLength(5)
    expect(alignments.every(options => options.behavior === 'instant')).toBe(true)
  })
})
