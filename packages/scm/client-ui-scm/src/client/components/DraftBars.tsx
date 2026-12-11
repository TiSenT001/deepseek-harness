/** Draft toolbars: branch creation, merge target, sync target, label, and rename. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { MUTED, SELECT, SMALL, TOOLBAR } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Branch-creation draft. */
export interface BranchDraft {
  readonly name: string
  readonly from: string | null
  readonly label: string
}

/** Merge-target draft. */
export interface MergeDraft {
  readonly source: string
  readonly label: string
  readonly target: string
}

/** Sync-target draft. */
export interface SyncDraft {
  readonly kind: 'pull' | 'push'
  readonly target: string
}

/** Label draft. */
export interface TagDraft {
  readonly target: string
  readonly label: string
  readonly name: string
}

/** Rename draft. */
export interface RenameDraft {
  readonly from: string
  readonly name: string
}

/** Everything the draft bars read and the writes they start. */
export interface DraftBarsProps {
  readonly t: Translate
  readonly busy: boolean
  readonly draft: BranchDraft | null
  readonly setDraft: Dispatch<SetStateAction<BranchDraft | null>>
  readonly mergeDraft: MergeDraft | null
  readonly setMergeDraft: Dispatch<SetStateAction<MergeDraft | null>>
  readonly syncDraft: SyncDraft | null
  readonly setSyncDraft: Dispatch<SetStateAction<SyncDraft | null>>
  readonly tagDraft: TagDraft | null
  readonly setTagDraft: Dispatch<SetStateAction<TagDraft | null>>
  readonly renameDraft: RenameDraft | null
  readonly setRenameDraft: Dispatch<SetStateAction<RenameDraft | null>>
  /** Local, non-current branches a merge can target. */
  readonly mergeTargets: readonly string[]
  readonly syncTargets: (kind: 'pull' | 'push') => readonly string[]
  readonly onSyncConfirm: (kind: 'pull' | 'push', target: string) => void
  readonly onCreateBranch: (name: string, from: string | null) => void
  readonly onBranchNameMissing: () => void
  readonly onMergeInto: (target: string, source: string) => void
  readonly onTagConfirm: () => void
  readonly onRenameConfirm: () => void
}

/**
 * Render the draft toolbars, each when its draft is open.
 * @param props - the open drafts, their setters, and the confirm actions.
 * @returns the draft bars.
 */
export function DraftBars(props: DraftBarsProps): ReactNode {
  const {
    t, busy, draft, setDraft, mergeDraft, setMergeDraft, syncDraft, setSyncDraft, tagDraft, setTagDraft,
    renameDraft, setRenameDraft, mergeTargets, syncTargets, onSyncConfirm, onCreateBranch, onBranchNameMissing,
    onMergeInto, onTagConfirm, onRenameConfirm,
  } = props
  return (
    <>
      {syncDraft !== null && (
        <div data-sync-target={syncDraft.kind} style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t(syncDraft.kind === 'pull' ? 'sync.pullSource' : 'sync.pushTarget')}</span>
          <select
            aria-label={t(syncDraft.kind === 'pull' ? 'sync.pullSource' : 'sync.pushTarget')}
            value={syncDraft.target}
            style={SELECT}
            onChange={event => setSyncDraft({ ...syncDraft, target: event.target.value })}
          >
            {[...new Set([syncDraft.target, ...syncTargets(syncDraft.kind)])].map(target => (
              <option key={target} value={target}>{target}</option>
            ))}
          </select>
          <span style={{ ...MUTED, flex: '1 1 280px', minWidth: 200 }}>
            {t(syncDraft.kind === 'pull' ? 'sync.pullHint' : 'sync.pushHint')} {t('sync.oneTimeHint')}
          </span>
          <button style={SMALL} disabled={busy} onClick={() => { setSyncDraft(null) }}>{t('toolbar.cancel')}</button>
          <button
            style={{ ...SMALL, borderColor: 'var(--dsw-alias-brand-primary)' }}
            disabled={busy || syncDraft.target.length === 0}
            onClick={() => { onSyncConfirm(syncDraft.kind, syncDraft.target) }}
          >
            {t(syncDraft.kind === 'pull' ? 'toolbar.pull' : 'toolbar.push')}
          </button>
        </div>
      )}

      {draft !== null && (
        <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('prompt.newFrom', { from: draft.label })}</span>
          <input
            autoFocus
            value={draft.name}
            onChange={event => setDraft({ ...draft, name: event.target.value })}
            style={{
              width: 180,
              padding: '3px 6px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button
            style={SMALL}
            onClick={() => {
              const name = draft.name.trim()
              if (name.length === 0) {
                onBranchNameMissing()
                return
              }
              const from = draft.from
              setDraft(null)
              onCreateBranch(name, from)
            }}
          >
            {t('toolbar.confirm')}
          </button>
          <button style={SMALL} onClick={() => { setDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}

      {mergeDraft !== null && (
        <div data-merge-target style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('prompt.mergeInto', { source: mergeDraft.label })}</span>
          <select
            aria-label={t('prompt.mergeTarget')}
            value={mergeDraft.target}
            style={SELECT}
            onChange={event => setMergeDraft({ ...mergeDraft, target: event.target.value })}
          >
            {mergeTargets.map(name => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <button
            style={SMALL}
            disabled={busy || mergeDraft.target.length === 0}
            onClick={() => {
              const pending = mergeDraft
              setMergeDraft(null)
              onMergeInto(pending.target, pending.source)
            }}
          >
            {t('toolbar.confirm')}
          </button>
          <button style={SMALL} onClick={() => { setMergeDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}

      {tagDraft !== null && (
        <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('tags.createAt', { target: tagDraft.label })}</span>
          <input
            autoFocus
            value={tagDraft.name}
            placeholder={t('tags.name')}
            onChange={event => setTagDraft({ ...tagDraft, name: event.target.value })}
            style={{
              width: 180,
              padding: '3px 6px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button style={SMALL} onClick={onTagConfirm}>{t('toolbar.confirm')}</button>
          <button style={SMALL} onClick={() => { setTagDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}

      {renameDraft !== null && (
        <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('branches.renameTo', { branch: renameDraft.from })}</span>
          <input
            autoFocus
            value={renameDraft.name}
            onChange={event => setRenameDraft({ ...renameDraft, name: event.target.value })}
            style={{
              width: 180,
              padding: '3px 6px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button style={SMALL} onClick={onRenameConfirm}>{t('toolbar.confirm')}</button>
          <button style={SMALL} onClick={() => { setRenameDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}
    </>
  )
}
