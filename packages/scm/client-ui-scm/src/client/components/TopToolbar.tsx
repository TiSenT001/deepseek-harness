/** Top toolbar: current branch, change-request badge, sync actions, commit entry, GitHub entry, and refresh. */

import type { ReactNode } from 'react'
import type { ScmBranchPr, ScmGithubStatus, ScmRepo } from '@deepseek-ai/dsh-scm/types'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  IconBranchOutlineRegular, IconChecklistOutlineRegular, IconChevronDownOutlineRegular, IconRefreshOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { IconScmFetch, IconScmGithub, IconScmPr, IconScmPull, IconScmPush } from '../icons.tsx'
import { checksMark } from '../format.ts'
import { ACTION, BRANCH_CHIP, COUNT_BADGE, DIVIDER, ICON_ACTION, MUTED, TOOLBAR } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the top toolbar reads and the actions it starts. */
export interface TopToolbarProps {
  readonly t: Translate
  readonly repo: ScmRepo
  readonly current: string
  readonly dirty: boolean
  /** Staged plus modified plus untracked paths, shown on the commit entry. */
  readonly changeCount: number
  readonly busy: boolean
  readonly prs: readonly ScmBranchPr[]
  readonly githubAuth: ScmGithubStatus | null
  readonly branchMenuOpen: boolean
  readonly onBranchMenuOpen: (open: boolean) => void
  readonly branchMenuItems: readonly MenuEntry[]
  readonly onChooseBranch: (id: string) => void
  readonly syncMenuOpen: 'pull' | 'push' | null
  readonly onSyncMenuOpen: (value: 'pull' | 'push' | null) => void
  readonly onPull: () => void
  readonly onPush: () => void
  readonly onFetch: () => void
  readonly onSyncDraft: (kind: 'pull' | 'push') => void
  readonly onCommit: () => void
  readonly onGithub: () => void
  readonly onNewBranch: () => void
  readonly onRefresh: () => void
}

/**
 * Render the top toolbar.
 * @param props - repository state and the actions the toolbar starts.
 * @returns the toolbar.
 */
export function TopToolbar(props: TopToolbarProps): ReactNode {
  const {
    t, repo, current, dirty, changeCount, busy, prs, githubAuth, branchMenuOpen, onBranchMenuOpen,
    branchMenuItems, onChooseBranch, syncMenuOpen, onSyncMenuOpen, onPull, onPush, onFetch, onSyncDraft,
    onCommit, onGithub, onNewBranch, onRefresh,
  } = props
  const setBranchMenuOpen = (value: boolean | ((previous: boolean) => boolean)): void => {
    onBranchMenuOpen(typeof value === 'function' ? value(branchMenuOpen) : value)
  }
  const setSyncMenuOpen = (value: 'pull' | 'push' | null | ((previous: 'pull' | 'push' | null) => 'pull' | 'push' | null)): void => {
    onSyncMenuOpen(typeof value === 'function' ? value(syncMenuOpen) : value)
  }
  return (
    <div style={TOOLBAR}>
      {/* Plastic hub: the current branch opens the switch menu. */}
      <Menu
        open={branchMenuOpen}
        portal
        anchor={(
          <button
            type="button"
            style={BRANCH_CHIP}
            title={t('branches.title')}
            aria-label={t('branches.title')}
            disabled={busy}
            onClick={() => { setBranchMenuOpen(value => !value) }}
          >
            <IconBranchOutlineRegular size={14} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {repo.detached ? t('repo.detached') : current}
            </span>
            <IconChevronDownOutlineRegular size={12} />
          </button>
        )}
        items={branchMenuItems}
        selectedId={repo.detached ? undefined : `branch:${current}`}
        onSelect={onChooseBranch}
        onClose={() => { setBranchMenuOpen(false) }}
        minWidthFromAnchor
      />
      <strong style={{ fontSize: 12, ...MUTED, fontWeight: 500 }}>{repo.name}</strong>
      {(() => {
        const pr = prs.find(item => item.branch === current)
        if (pr === undefined) return null
        return (
          <a
            href={pr.url}
            target="_blank"
            rel="noreferrer"
            title={t('prs.badgeTitle', {
              number: pr.number,
              state: pr.state,
              review: pr.review,
              checks: pr.checks,
              draft: pr.draft ? t('prs.draftSuffix') : '',
            })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              fontSize: 11,
              color: pr.checks === 'failure' ? 'var(--dsw-alias-state-error-primary)'
                : pr.checks === 'success' ? 'var(--dsw-alias-state-success-primary)'
                  : 'var(--dsw-alias-brand-primary)',
              textDecoration: 'none',
              padding: '0 5px',
              border: '1px solid var(--dsw-alias-border-l1)',
              borderRadius: 8,
            }}
          >
            <IconScmPr size={12} />
            #{pr.number} {checksMark(pr.checks)}
            {pr.review === 'changes-requested' ? ' !' : pr.review === 'approved' ? ' ✓' : ''}
          </a>
        )
      })()}
      <span style={{ flex: 1 }} />
      <span style={{ display: 'inline-flex' }}>
        <button
          type="button"
          style={{ ...ACTION, borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
          title={t('toolbar.pull')}
          disabled={busy || repo.detached}
          onClick={onPull}
        >
          <IconScmPull size={14} />
          {t('toolbar.pull')}
          {repo.behind > 0 && <span style={COUNT_BADGE}>{repo.behind}↓</span>}
        </button>
        <Menu
          open={syncMenuOpen === 'pull'}
          portal
          anchor={(
            <button
              type="button"
              style={{ ...ACTION, padding: '3px 4px', borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none' }}
              title={t('sync.pullOptions')}
              aria-label={t('sync.pullOptions')}
              disabled={busy || repo.detached}
              onClick={() => { setSyncMenuOpen(value => value === 'pull' ? null : 'pull') }}
            >
              <IconChevronDownOutlineRegular size={12} />
            </button>
          )}
          items={[
            { id: 'fetch', label: t('toolbar.fetch'), icon: <IconScmFetch size={16} /> },
            { id: 'select', label: t('sync.choosePull'), icon: <IconScmPull size={16} /> },
          ]}
          onSelect={(id) => {
            setSyncMenuOpen(null)
            if (id === 'fetch') onFetch()
            else if (id === 'select') onSyncDraft('pull')
          }}
          onClose={() => { setSyncMenuOpen(null) }}
          minWidthFromAnchor
        />
      </span>
      <span style={{ display: 'inline-flex' }}>
        <button
          type="button"
          style={{ ...ACTION, borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
          title={t('toolbar.push')}
          disabled={busy || repo.detached}
          onClick={onPush}
        >
          <IconScmPush size={14} />
          {t('toolbar.push')}
          {repo.ahead > 0 && <span style={COUNT_BADGE}>{repo.ahead}↑</span>}
        </button>
        <Menu
          open={syncMenuOpen === 'push'}
          portal
          anchor={(
            <button
              type="button"
              style={{ ...ACTION, padding: '3px 4px', borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none' }}
              title={t('sync.pushOptions')}
              aria-label={t('sync.pushOptions')}
              disabled={busy || repo.detached}
              onClick={() => { setSyncMenuOpen(value => value === 'push' ? null : 'push') }}
            >
              <IconChevronDownOutlineRegular size={12} />
            </button>
          )}
          items={[{ id: 'select', label: t('sync.choosePush'), icon: <IconScmPush size={16} /> }]}
          onSelect={() => { onSyncDraft('push') }}
          onClose={() => { setSyncMenuOpen(null) }}
          minWidthFromAnchor
        />
      </span>
      <button
        type="button"
        style={ACTION}
        title={t('toolbar.commit')}
        disabled={!dirty}
        onClick={onCommit}
      >
        <IconChecklistOutlineRegular size={14} />
        {t('toolbar.commit')}
        {dirty && <span style={COUNT_BADGE}>{changeCount}</span>}
      </button>
      <span style={DIVIDER} />
      <button
        type="button"
        style={githubAuth?.signedIn === true
          ? ACTION
          : { ...ACTION, borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' }}
        title={githubAuth?.signedIn === true
          ? t('github.signedIn', { login: githubAuth.accounts[0]?.login ?? '' })
          : t('github.signInHint')}
        aria-label={t('github.title')}
        disabled={busy}
        onClick={onGithub}
      >
        <IconScmGithub size={14} />
        <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {githubAuth?.signedIn === true ? githubAuth.accounts[0]?.login ?? t('github.title') : t('github.signInShort')}
        </span>
      </button>
      <span style={DIVIDER} />
      <button
        type="button"
        style={ICON_ACTION}
        title={t('toolbar.newBranch')}
        aria-label={t('toolbar.newBranch')}
        disabled={busy}
        onClick={onNewBranch}
      >
        <IconBranchOutlineRegular size={14} />
      </button>
      <button
        type="button"
        style={ICON_ACTION}
        title={t('toolbar.refresh')}
        aria-label={t('toolbar.refresh')}
        disabled={busy}
        onClick={onRefresh}
      >
        <IconRefreshOutlineRegular size={14} />
      </button>
    </div>
  )
}
