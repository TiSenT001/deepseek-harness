/** GitHub panel: account state, repository listing, and clone targets. */

import type { ReactNode } from 'react'
import type { ScmGithubRepo, ScmGithubStatus } from '@deepseek-ai/dsh-scm/types'
import { IconScmGithub } from '../icons.tsx'
import { COUNT_BADGE, MUTED, SMALL, TITLE } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** One loaded GitHub snapshot. */
export interface GithubSnapshot {
  readonly status: ScmGithubStatus
  readonly repos: readonly ScmGithubRepo[]
}

/** Everything the GitHub panel reads and the actions it starts. */
export interface GithubPanelProps {
  readonly t: Translate
  readonly busy: boolean
  readonly githubData: GithubSnapshot | null
  readonly showSignIn: boolean
  readonly onToggleSignIn: () => void
  readonly renderSignIn: () => ReactNode
  readonly onRefresh: () => void
  readonly onClone: (repo: ScmGithubRepo) => void
}

/**
 * Render the GitHub panel.
 * @param props - account state, repositories, and the panel's actions.
 * @returns the panel.
 */
export function GithubPanel(props: GithubPanelProps): ReactNode {
  const { t, busy, githubData, showSignIn, onToggleSignIn, renderSignIn, onRefresh, onClone } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <span style={TITLE}>{t('github.title')}</span>
        <span style={{ flex: 1 }} />
        <button style={SMALL} disabled={busy} onClick={onRefresh}>{t('toolbar.refresh')}</button>
      </div>
      {githubData === null && <div style={MUTED}>{t('loading')}</div>}
      {githubData !== null && !githubData.status.available && (
        <div style={MUTED}>{t('github.unavailable')}</div>
      )}
      {githubData !== null && githubData.status.available && !githubData.status.signedIn && renderSignIn()}
      {githubData !== null && githubData.status.signedIn && (
        <>
          <div style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            fontSize: 12,
            padding: '6px 10px',
            border: '1px solid var(--dsw-alias-border-l1)',
            borderRadius: 8,
            background: 'var(--dsw-alias-bg-layer-1)',
          }}>
            <IconScmGithub size={14} />
            {githubData.status.accounts.map(account => (
              <span key={`${account.host}/${account.login}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>{account.login}</span>
                <span style={MUTED}>{account.host}</span>
              </span>
            ))}
            <span style={{ flex: 1 }} />
            <span style={MUTED}>{t('github.repoCount', { count: githubData.repos.length })}</span>
            <button type="button" style={SMALL} onClick={onToggleSignIn}>{t('github.reauth')}</button>
          </div>
          {showSignIn && renderSignIn()}
          {githubData.repos.length === 0 && <div style={MUTED}>{t('github.empty')}</div>}
          {githubData.repos.map(repo => (
            <div key={repo.name} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={repo.url}>
                {repo.name}
              </span>
              {repo.private && <span style={COUNT_BADGE}>{t('github.private')}</span>}
              {repo.branch !== null && <span style={MUTED}>{repo.branch}</span>}
              <button type="button" style={SMALL} disabled={busy} onClick={() => { onClone(repo) }}>
                {t('github.clone')}
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
