/** GitHub sign-in card: token entry and login hint. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { IconScmGithub } from '../icons.tsx'
import { SMALL } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the sign-in card reads and the login it starts. */
export interface SignInCardProps {
  readonly t: Translate
  readonly token: string
  readonly setToken: Dispatch<SetStateAction<string>>
  readonly signingIn: boolean
  readonly onSignIn: () => void
}

/**
 * Render the GitHub sign-in card.
 * @param props - token entry state and the login action.
 * @returns the card.
 */
export function SignInCard(props: SignInCardProps): ReactNode {
  const { t, token, setToken, signingIn, onSignIn } = props
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      padding: '10px 12px',
      border: '1px solid var(--dsw-alias-border-l1)',
      borderRadius: 8,
      background: 'var(--dsw-alias-bg-layer-1)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
        <IconScmGithub size={14} />
        {t('github.signIn')}
      </div>
      <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.5 }}>
        {t('github.signInHint')}
      </span>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="password"
          value={token}
          autoComplete="off"
          placeholder={t('github.token')}
          aria-label={t('github.token')}
          onChange={event => setToken(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && token.trim().length > 0) onSignIn()
          }}
          style={{
            flex: 1,
            minWidth: 0,
            padding: '4px 8px',
            fontSize: 12,
            borderRadius: 6,
            border: '1px solid var(--dsw-alias-border-l1)',
            background: 'var(--dsw-alias-bg-base)',
            color: 'var(--dsw-alias-label-primary)',
          }}
        />
        <button
          type="button"
          style={{ ...SMALL, padding: '3px 10px', borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' }}
          disabled={signingIn || token.trim().length === 0}
          onClick={onSignIn}
        >
          {signingIn ? t('loading') : t('github.login')}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <a
          href="https://github.com/settings/tokens/new?scopes=repo,read:org&description=DeepSeek%20Harness"
          target="_blank"
          rel="noreferrer"
          style={{ fontSize: 11, color: 'var(--dsw-alias-brand-primary)', textDecoration: 'none' }}
        >
          {t('github.createToken')}
        </a>
        <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)' }}>{t('github.terminalFallback')}</span>
      </div>
    </div>
  )
}
