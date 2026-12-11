/** Secondary detail panels: GitHub, changesets, and blame. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { ScmBlame, ScmCommit, ScmGithubRepo } from '@deepseek-ai/dsh-scm/types'
import { GithubPanel } from '../panels/GithubPanel.tsx'
import { ChangesetsPanel } from '../panels/ChangesetsPanel.tsx'
import { BlamePanel } from '../panels/BlamePanel.tsx'
import { SignInCard } from '../panels/SignInCard.tsx'
import type { GithubSnapshot } from '../hooks/useGithub.ts'
import type { Translate } from '../translate.ts'
import type { ScmTab } from '../hooks/useSelection.ts'

/** Everything the secondary panels read and the actions they start. */
export interface DetailExtrasProps {
  readonly t: Translate
  readonly tab: ScmTab
  readonly busy: boolean
  readonly selected: string | null
  readonly commits: readonly ScmCommit[]
  readonly onOpenCommit: (id: string) => void
  // GitHub
  readonly githubData: GithubSnapshot | null
  readonly showSignIn: boolean
  readonly setShowSignIn: Dispatch<SetStateAction<boolean>>
  readonly token: string
  readonly setToken: Dispatch<SetStateAction<string>>
  readonly signingIn: boolean
  readonly signIn: () => void
  readonly setGithubData: Dispatch<SetStateAction<GithubSnapshot | null>>
  readonly cloneAndSwitch: (repo: ScmGithubRepo) => void
  // Changesets
  readonly changesetFilter: string
  readonly setChangesetFilter: Dispatch<SetStateAction<string>>
  readonly deepResults: readonly ScmCommit[] | null
  readonly deepLabel: string | null
  readonly runSearch: () => void
  readonly setDeepResults: Dispatch<SetStateAction<readonly ScmCommit[] | null>>
  readonly setDeepLabel: Dispatch<SetStateAction<string | null>>
  readonly revealCommit: (id: string) => void
  // Blame
  readonly blameData: ScmBlame | null
  readonly blameError: string | null
  readonly workspaceHead: string | null
  readonly showFileHistory: (path: string) => void
  readonly openBlame: (path: string, revision: string) => void
  readonly openBlameParent: (path: string, commit: string) => void
}

/**
 * Render the GitHub, changesets, and blame panels when their tab is showing.
 * @param props - panel data and the actions they start.
 * @returns the secondary panels.
 */
export function DetailExtras(props: DetailExtrasProps): ReactNode {
  const {
    t, tab, busy, selected, commits, onOpenCommit, githubData, showSignIn, setShowSignIn, token, setToken, signingIn,
    signIn, setGithubData, cloneAndSwitch, changesetFilter, setChangesetFilter, deepResults, deepLabel, runSearch,
    setDeepResults, setDeepLabel, revealCommit, blameData, blameError, workspaceHead, showFileHistory, openBlame,
    openBlameParent,
  } = props
  return (
    <>
      {tab === 'github' && (
        <GithubPanel
          t={t}
          busy={busy}
          githubData={githubData}
          showSignIn={showSignIn}
          onToggleSignIn={() => { setShowSignIn(value => !value) }}
          renderSignIn={() => <SignInCard t={t} token={token} setToken={setToken} signingIn={signingIn} onSignIn={signIn} />}
          onRefresh={() => { setGithubData(null) }}
          onClone={repo => { cloneAndSwitch(repo) }}
        />
      )}

      {tab === 'changesets' && (
        <ChangesetsPanel
          t={t}
          busy={busy}
          commits={commits}
          changesetFilter={changesetFilter}
          setChangesetFilter={setChangesetFilter}
          deepResults={deepResults}
          deepLabel={deepLabel}
          selected={selected}
          onRunSearch={runSearch}
          onClearSearch={() => { setDeepResults(null); setDeepLabel(null) }}
          onOpenCommit={(id) => { onOpenCommit(id); revealCommit(id) }}
        />
      )}

      {tab === 'blame' && (
        <BlamePanel
          t={t}
          busy={busy}
          blameData={blameData}
          blameError={blameError}
          workspaceHead={workspaceHead}
          onHistory={path => { showFileHistory(path) }}
          onAtHead={(path, revision) => { openBlame(path, revision) }}
          onOpenParent={(path, commit) => { openBlameParent(path, commit) }}
          onOpenCommit={onOpenCommit}
        />
      )}
    </>
  )
}
