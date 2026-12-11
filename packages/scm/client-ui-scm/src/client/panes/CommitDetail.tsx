/** Commit detail pane: message, files, review comments, and the patch. */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { ScmCommentAnchor, ScmCommitDetail, ScmReviewComment } from '@deepseek-ai/dsh-scm/types'
import { authorColor } from '../layout.ts'
import { DiffView, lineId } from '../DiffView.tsx'
import { Section } from '../components/Section.tsx'
import { MUTED, SMALL } from '../styles.ts'
import type { Translate } from '../translate.ts'

/**
 * One commit's detail: metadata, changed files, review comments, and the patch.
 * @param props - commit detail, locale lookup, and the pane's actions.
 * @returns the detail pane.
 */
export function CommitDetail({
  detail, t, patchOpen, onPatchOpenChange, comments, onBranch, onCompare, onTag, onBlame, onCherryPick,
  onAddComment, onDeleteComment, onPushNotes, onPullNotes, onPublish,
}: {
  readonly detail: ScmCommitDetail
  readonly t: Translate
  readonly patchOpen: boolean
  readonly onPatchOpenChange: (open: boolean) => void
  readonly comments: readonly ScmReviewComment[]
  readonly onBranch: () => void
  readonly onCompare: () => void
  readonly onTag: () => void
  readonly onBlame: (path: string) => void
  readonly onCherryPick: () => void
  readonly onAddComment: (body: string, anchor: ScmCommentAnchor | null) => void
  readonly onDeleteComment: (id: string) => void
  readonly onPushNotes: () => void
  readonly onPullNotes: () => void
  readonly onPublish: () => void
}): ReactNode {
  const [draft, setDraft] = useState('')
  const [anchor, setAnchor] = useState<ScmCommentAnchor | null>(null)
  const [commentFilter, setCommentFilter] = useState('')
  const [highlight, setHighlight] = useState<ScmCommentAnchor | null>(null)

  useEffect(() => {
    if (highlight === null) return
    const target = document.getElementById(lineId(highlight.path, highlight.side, highlight.line))
    target?.scrollIntoView({ block: 'center' })
  }, [highlight])

  const lines = detail.patch.split(/\r?\n/)
  const shown = lines.slice(0, 400).join('\n')
  /** Distinct file paths the anchored comments point at, for the quick filter chips. */
  const anchorPaths = [...new Set(comments.flatMap((comment) =>
    (comment.anchor === undefined || comment.anchor === null ? [] : [comment.anchor.path])))]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{detail.subject}</div>
      <div style={MUTED}>{detail.short} · {new Date(detail.time).toLocaleString()}</div>
      <div style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
        <span style={{ width: 8, height: 8, borderRadius: 4, background: authorColor(detail.email) }} />
        {detail.author}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button style={SMALL} onClick={onBranch}>{t('detail.branchHere')}</button>
        <button style={SMALL} onClick={onCompare}>{t('detail.compareHere')}</button>
        <button style={SMALL} onClick={onTag}>{t('tags.create')}</button>
        <button style={SMALL} onClick={onCherryPick}>{t('detail.cherryPick')}</button>
      </div>
      {detail.body.length > 0 && <div style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{detail.body}</div>}
      <Section id="files" title={`${t('detail.files')} (${detail.files.length})`}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {detail.files.map(file => (
            <div key={file.path} style={{ display: 'flex', gap: 6, fontSize: 12 }}>
              <button
                type="button"
                onClick={() => { onBlame(file.path) }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--dsw-alias-label-primary)',
                  textAlign: 'left',
                  cursor: 'pointer',
                  padding: 0,
                  fontSize: 12,
                }}
              >
                {file.path}
              </button>
              <span style={{ color: 'var(--dsw-alias-state-success-primary)' }}>+{file.additions}</span>
              <span style={{ color: 'var(--dsw-alias-state-error-primary)' }}>-{file.deletions}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section
        id="review"
        title={`${t('review.title')} (${comments.length})`}
        actions={<>
          <button style={SMALL} onClick={onPullNotes}>{t('review.pull')}</button>
          <button style={SMALL} onClick={onPushNotes}>{t('review.push')}</button>
          <button
            style={SMALL}
            disabled={comments.every(comment => comment.anchor === undefined || comment.anchor === null)}
            onClick={onPublish}
          >
            {t('review.publish')}
          </button>
        </>}
      >
        {comments.length > 1 && (
          <input
            value={commentFilter}
            placeholder={t('review.filter')}
            onChange={event => setCommentFilter(event.target.value)}
            style={{
              padding: '2px 8px',
              fontSize: 11,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
        )}
        {anchorPaths.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {anchorPaths.map(path => (
              <button
                key={path}
                type="button"
                onClick={() => setCommentFilter(commentFilter === path ? '' : path)}
                style={{
                  ...SMALL,
                  fontSize: 10,
                  borderColor: commentFilter === path ? 'var(--dsw-alias-brand-primary)' : undefined,
                  color: commentFilter === path ? 'var(--dsw-alias-brand-primary)' : undefined,
                }}
              >
                {path}
              </button>
            ))}
          </div>
        )}
        {comments
          .filter((comment) => {
            const needle = commentFilter.trim().toLowerCase()
            if (needle.length === 0) return true
            const anchorText = comment.anchor === undefined || comment.anchor === null ? '' : comment.anchor.path
            return `${comment.author} ${comment.body} ${anchorText}`.toLowerCase().includes(needle)
          })
          .map(comment => (
            <div key={comment.id} style={{ display: 'flex', gap: 6, fontSize: 12, alignItems: 'flex-start' }}>
              {(comment.anchor !== undefined && comment.anchor !== null) && (
                <button
                  type="button"
                  title={t('review.jump')}
                  style={{
                    ...MUTED,
                    flex: 'none',
                    fontSize: 10,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                  onClick={() => {
                    const target = comment.anchor
                    if (target !== undefined && target !== null) setHighlight(target)
                  }}
                >
                  {comment.anchor.path}:{comment.anchor.line}
                </button>
              )}
              <span style={{ color: 'var(--dsw-alias-brand-primary)', flex: 'none' }}>{comment.author}</span>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'pre-wrap' }}>{comment.body}</span>
              <button style={SMALL} title={t('review.delete')} onClick={() => { onDeleteComment(comment.id) }}>×</button>
            </div>
          ))}
        {anchor !== null && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
            <span style={{ color: 'var(--dsw-alias-brand-primary)' }}>{anchor.path}:{anchor.line} ({anchor.side})</span>
            <button style={SMALL} onClick={() => { setAnchor(null) }}>{t('toolbar.close')}</button>
          </div>
        )}
        <div style={{ display: 'flex', gap: 4 }}>
          <input
            value={draft}
            placeholder={anchor === null ? t('review.placeholder') : `${anchor.path}:${anchor.line}`}
            onChange={event => setDraft(event.target.value)}
            style={{
              flex: 1,
              minWidth: 0,
              padding: '3px 8px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button
            style={SMALL}
            disabled={draft.trim().length === 0}
            onClick={() => {
              const body = draft.trim()
              if (body.length === 0) return
              setDraft('')
              onAddComment(body, anchor)
              setAnchor(null)
            }}
          >
            {t('review.add')}
          </button>
        </div>
      </Section>
      <Section id="patch" title={t('detail.patch')} open={patchOpen} onOpenChange={onPatchOpenChange}>
        {detail.patchTruncated && <div style={MUTED}>{t('detail.truncated')}</div>}
        <DiffView text={shown} onComment={(path, side, line) => { setAnchor({ path, side, line }) }} highlight={highlight} />
      </Section>
    </div>
  )
}
