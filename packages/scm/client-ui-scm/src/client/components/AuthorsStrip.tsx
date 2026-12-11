/** Authors strip: contributors of the loaded history with commit counts. */

import type { ReactNode } from 'react'
import { authorColor } from '../layout.ts'
import { initials, relative } from '../format.ts'
import { MUTED, TITLE, TOOLBAR } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** One contributor row. */
export interface AuthorEntry {
  readonly name: string
  readonly email: string
  readonly time: number
  readonly count: number
}

/** Everything the strip reads. */
export interface AuthorsStripProps {
  readonly t: Translate
  readonly authors: readonly AuthorEntry[]
}

/**
 * Render the authors strip.
 * @param props - locale lookup and the contributors.
 * @returns the strip.
 */
export function AuthorsStrip(props: AuthorsStripProps): ReactNode {
  const { t, authors } = props
  if (authors.length === 0) return null
  return (
    <div style={{ ...TOOLBAR, paddingTop: 3, paddingBottom: 3, gap: 8, flexWrap: 'nowrap', overflowX: 'auto' }}>
      <span style={{ ...TITLE, flex: '0 0 auto' }}>{t('collab.title')}</span>
      {authors.map(author => (
        <span
          key={author.email}
          title={`${author.name} <${author.email}> · ${t('collab.commits', { count: author.count })}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, flex: '0 0 auto' }}
        >
          <span style={{
            width: 16,
            height: 16,
            borderRadius: 8,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 8,
            fontWeight: 600,
            border: `1px solid ${authorColor(author.email)}`,
            color: authorColor(author.email),
            background: 'var(--dsw-alias-bg-layer-2)',
          }}>
            {initials(author.name)}
          </span>
          <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {author.name}
          </span>
          <span style={{ ...MUTED, fontSize: 11 }}>{author.count}</span>
          <span style={{ ...MUTED, fontSize: 11 }}>{relative(author.time)}</span>
        </span>
      ))}
    </div>
  )
}
