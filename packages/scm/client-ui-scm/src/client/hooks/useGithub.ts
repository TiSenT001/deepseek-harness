/** GitHub state and actions of the version-control panel. */

import { useEffect, useState } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmGithubRepo, ScmGithubStatus } from '@deepseek-ai/dsh-scm/types'
import type { Translate } from '../translate.ts'

/** One loaded GitHub snapshot. */
export interface GithubSnapshot {
  readonly status: ScmGithubStatus
  readonly repos: readonly ScmGithubRepo[]
}



/** Host services the hook reports through. */
export interface GithubHost {
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  /** Whether the GitHub tab is showing, so it loads lazily on first visit. */
  readonly active: boolean
  readonly githubStatus: (signal: AbortSignal) => Promise<RemoteResult<ScmGithubStatus>>
  readonly githubRepos: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmGithubRepo[]>>
  readonly githubLogin: (token: string, signal: AbortSignal) => Promise<RemoteResult<ScmGithubStatus>>
  readonly cloneRepo: (url: string, signal: AbortSignal) => Promise<RemoteResult<string>>
  readonly switchWorkspace: (path: string, signal: AbortSignal) => Promise<RemoteResult<string>>
  readonly reload: () => void
  readonly setBusy: (value: string | null) => void
  readonly notify: (ok: boolean, text: string) => void
  readonly confirm: (text: string, run: () => void) => void
}

/** State and actions the GitHub panel reads. */
export interface GithubState {
  readonly githubAuth: ScmGithubStatus | null
  readonly githubData: GithubSnapshot | null
  readonly setGithubData: Dispatch<SetStateAction<GithubSnapshot | null>>
  readonly token: string
  readonly setToken: Dispatch<SetStateAction<string>>
  readonly showSignIn: boolean
  readonly setShowSignIn: Dispatch<SetStateAction<boolean>>
  readonly signingIn: boolean
  readonly signIn: () => Promise<void>
  readonly cloneAndSwitch: (repo: ScmGithubRepo) => void
}

/**
 * Own the GitHub account state: probe the sign-in state, load repositories on first visit, sign in, and clone.
 * @param host - locale, liveness, remote calls, and the panel's shared notices.
 * @returns the state and actions the GitHub panel reads.
 */
export function useGithub(host: GithubHost): GithubState {
  const { t, alive, active, githubStatus, githubRepos, githubLogin, cloneRepo, switchWorkspace, reload, setBusy, notify, confirm } = host
  const [githubData, setGithubData] = useState<GithubSnapshot | null>(null)
  const [githubAuth, setGithubAuth] = useState<ScmGithubStatus | null>(null)
  const [token, setToken] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [showSignIn, setShowSignIn] = useState(false)

  // The GitHub tab loads lazily on first visit; leaving and re-entering reuses the cache.
  useEffect(() => {
    if (!active || githubData !== null) return
    const controller = new AbortController()
    void (async () => {
      const [status, repos] = await Promise.all([githubStatus(controller.signal), githubRepos(controller.signal)])
      if (!alive.current) return
      if (status.ok && repos.ok) setGithubData({ status: status.value, repos: repos.value })
      else notify(false, status.ok ? (repos.ok ? '' : repos.error.message) : status.error.message)
    })()
    return () => { controller.abort() }
  }, [active, githubData, githubStatus, githubRepos, alive])

  // The toolbar entry shows the sign-in state before the GitHub tab is first opened.
  useEffect(() => {
    const controller = new AbortController()
    void githubStatus(controller.signal).then((result) => {
      if (alive.current && result.ok) setGithubAuth(result.value)
    })
    return () => { controller.abort() }
  }, [githubStatus, alive])

  const signIn = async (): Promise<void> => {
    const candidate = token.trim()
    if (candidate.length === 0) return
    setSigningIn(true)
    try {
      const result = await githubLogin(candidate, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.code === 'scm/invalid-token' ? t('github.invalidToken') : result.error.message)
        return
      }
      setGithubAuth(result.value)
      setToken('')
      setGithubData(null)
      notify(true, t('github.signedIn', { login: result.value.accounts[0]?.login ?? 'GitHub' }))
      setShowSignIn(false)
    } finally {
      if (alive.current) setSigningIn(false)
    }
  }

  const cloneAndSwitch = (repo: ScmGithubRepo): void => {
    confirm(t('github.cloneConfirm', { name: repo.name }), () => {
      void (async () => {
        setBusy('clone')
        try {
          const cloned = await cloneRepo(repo.url, new AbortController().signal)
          if (!alive.current) return
          if (!cloned.ok) {
            notify(false, cloned.error.message)
            return
          }
          const switched = await switchWorkspace(cloned.value, new AbortController().signal)
          if (!alive.current) return
          if (switched.ok) {
            notify(true, t('github.cloned', { path: cloned.value }))
            setGithubData(null)
            reload()
          } else {
            notify(false, switched.error.message)
          }
        } finally {
          if (alive.current) setBusy(null)
        }
      })()
    })
  }

  return {
    githubAuth,
    githubData,
    setGithubData,
    token,
    setToken,
    showSignIn,
    setShowSignIn,
    signingIn,
    signIn,
    cloneAndSwitch,
  }
}
