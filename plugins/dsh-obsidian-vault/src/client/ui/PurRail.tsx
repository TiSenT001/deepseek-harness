import type { JSX } from 'react'
/**
 * The Pur canvas rail: inspector, board outline, image list, and the preview
 * area that the canvas "open on right" menu action fills. It reads the shared
 * inspection snapshots published by the canvas pane and sends focus commands
 * back, so it works the same in the main panel and inside the right Sidebar.
 * @module dsh-obsidian-vault/client/ui/PurRail
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { NoteDto } from '../../protocol.ts'
import { fetchNote, purAssetUrl } from '../api.ts'
import type { Translate } from '../i18n.ts'
import { MarkdownDelegateProvider, MarkdownText, type MarkdownLabels } from '../primitives.ts'
import { css } from './theme.ts'
import {
  PUR_RAIL_SELECTION_LIMIT,
  filterPurImages,
  focusPurElement,
  formatPurSelectionInfo,
  getPurInspectionSnapshot,
  isExternalPurTarget,
  purPreviewOpenPath,
  purSelectionGroupLabel,
  renamePurElement,
  subscribePurInspection,
  visiblePurOutline,
  type PurInspectionImage,
  type PurInspectionKind,
  type PurInspectionSelection,
  type PurInspectionSnapshot,
  type PurRailPreview,
  type PurSelectionInfoCopy,
} from './kit/pur-inspection.ts'
import { copyPurImagesToClipboard } from './kit/pur-clipboard.ts'

/** Rail sections the canvas rail can show. */
export type PurRailSection = 'selection' | 'outline' | 'images'

/** Props for {@link PurRail}. */
export interface PurRailProps {
  readonly t: Translate
  /** Markdown labels shared with the workspace renderer. */
  readonly labels: MarkdownLabels
  /** Vault path of the active canvas document. */
  readonly path: string
  /** Target opened on the right, or undefined for the regular sections. */
  readonly preview: PurRailPreview | undefined
  /** Leave preview mode and return to the canvas sections. */
  readonly onClosePreview: () => void
  /** Open one target in the rail preview (the canvas "open on right" route). */
  readonly onOpenRight: (target: string) => void
  /** Extra classes, used by the narrow-screen drawer state. */
  readonly className?: string
}

/** One measured picture size in natural pixels. */
interface PurImageSize {
  readonly w: number
  readonly h: number
}

/** Resolution lookups are cached for the session so switching selection does not refetch. */
const resolutionCache = new Map<string, PurImageSize | null>()

/**
 * Resolve one image reference to a browser URL.
 * @param reference - vault path, `pur-asset:` reference, data URL or remote URL.
 * @returns the URL, or undefined when there is no source.
 */
function purImageSourceUrl(reference: string | undefined): string | undefined {
  if (reference === undefined || reference === '') return undefined
  if (/^data:/i.test(reference) || /^https?:/i.test(reference)) return reference
  return purAssetUrl(reference)
}

/**
 * Pick the cheapest source for one image-list thumbnail.
 * @param image - image list entry.
 * @returns the URL to load lazily, or undefined when the card has no picture.
 */
function purThumbUrl(image: PurInspectionImage): string | undefined {
  if (image.thumb !== '') return purAssetUrl(image.thumb)
  if (image.dataURL !== '') return image.dataURL
  return purImageSourceUrl(image.original)
}

/**
 * Display name for one preview target when no image entry matched it.
 * @param target - `pur-asset:` reference, vault path or URL.
 * @returns the asset id, file name, or the target itself.
 */
function targetTitle(target: string): string {
  if (target.startsWith('pur-asset:')) return target.slice('pur-asset:'.length)
  const clean = target.split(/[?#]/)[0] ?? ''
  const base = clean.slice(Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\')) + 1)
  return base !== '' ? base : target
}

/** First non-empty line of a text body. */
function firstLineOf(value: string): string {
  for (const line of value.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed !== '') return trimmed
  }
  return ''
}

/**
 * Read a picture's natural size once, cached per source URL.
 * @param source - resolved image URL, or undefined when absent.
 * @returns the natural size, or undefined while loading or on failure.
 */
function useImageResolution(source: string | undefined): PurImageSize | undefined {
  const [loaded, setLoaded] = useState<{ readonly source: string; readonly size: PurImageSize } | null>(null)
  useEffect(() => {
    if (source === undefined || source === '') return undefined
    const cached = resolutionCache.get(source)
    if (cached !== undefined) {
      if (cached !== null) setLoaded({ source, size: cached })
      return undefined
    }
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      const size = image.naturalWidth > 0 && image.naturalHeight > 0
        ? { w: image.naturalWidth, h: image.naturalHeight }
        : null
      resolutionCache.set(source, size)
      if (!cancelled && size !== null) setLoaded({ source, size })
    }
    image.onerror = () => {
      resolutionCache.set(source, null)
    }
    image.src = source
    return () => {
      cancelled = true
    }
  }, [source])
  if (source === undefined || source === '') return undefined
  const cached = resolutionCache.get(source)
  if (cached !== undefined) return cached ?? undefined
  return loaded !== null && loaded.source === source ? loaded.size : undefined
}

/**
 * Copy text and keep a short "copied" flag per element for button feedback.
 * @returns the copied element id and the copy action.
 */
function useCopyFeedback(): { readonly copiedId: string | undefined; readonly copy: (id: string, text: string) => void } {
  const [copiedId, setCopiedId] = useState<string | undefined>()
  const timerRef = useRef<number | null>(null)
  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])
  const copy = useCallback((id: string, text: string) => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined) return
    void clipboard.writeText(text).then(() => {
      setCopiedId(id)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => setCopiedId(undefined), 1600)
    }).catch(() => undefined)
  }, [])
  return { copiedId, copy }
}

/** One inspector field row. */
function MetaRow({ label, value }: { readonly label: string; readonly value: string }): JSX.Element {
  return (
    <>
      <dt className="ov-pur-rail-meta-key">{label}</dt>
      <dd className="ov-pur-rail-meta-value" title={value}>{value}</dd>
    </>
  )
}

/** Fallback name for an element that carries no label of its own. */
function defaultLabel(t: Translate, kind: PurInspectionKind): string {
  switch (kind) {
    case 'image':
      return t('purRailImage')
    case 'text':
      return t('purRailUntitledText')
    case 'note-link':
      return t('purRailKindNoteLink')
    case 'code-node':
      return t('purRailKindCodeNode')
    case 'group':
      return t('purRailUntitledGroup')
    case 'line':
      return t('purRailKindLine')
  }
}

/** Build the localized kind names used by badges, filters and copy info. */
function useKindLabels(t: Translate): Record<PurInspectionKind, string> {
  return useMemo<Record<PurInspectionKind, string>>(() => ({
    image: t('purRailKindImage'),
    text: t('purRailKindText'),
    'note-link': t('purRailKindNoteLink'),
    'code-node': t('purRailKindCodeNode'),
    group: t('purRailKindGroup'),
    line: t('purRailKindLine'),
  }), [t])
}

/** Build the localized field names copied by the inspector action. */
function useCopyLabels(t: Translate): PurSelectionInfoCopy {
  return useMemo<PurSelectionInfoCopy>(() => ({
    type: t('purRailFieldType'),
    title: t('purRailFieldTitle'),
    summary: t('purRailFieldSummary'),
    size: t('purRailFieldSize'),
    position: t('purRailFieldPosition'),
    group: t('purRailFieldGroup'),
    file: t('purRailFieldFile'),
    source: t('purRailFieldSource'),
    link: t('purRailFieldLink'),
    inlineImage: t('purRailInlineImage'),
    topLevel: t('purRailTopLevel'),
    unnamedGroup: t('purRailUntitledGroup'),
  }), [t])
}

/** Props shared by the three body sections. */
interface SectionProps {
  readonly t: Translate
  readonly path: string
  readonly snapshot: PurInspectionSnapshot
  readonly kindLabels: Record<PurInspectionKind, string>
}

/** One selected element: kind, title or summary, dimensions, source, group and actions. */
function PurSelectionCard({
  t, path, kindLabels, copyLabels, selection, copied, onCopy, onOpenRight,
}: {
  readonly t: Translate
  readonly path: string
  readonly kindLabels: Record<PurInspectionKind, string>
  readonly copyLabels: PurSelectionInfoCopy
  readonly selection: PurInspectionSelection
  readonly copied: boolean
  readonly onCopy: (id: string, text: string) => void
  readonly onOpenRight: (target: string) => void
}): JSX.Element {
  const kindLabel = kindLabels[selection.kind]
  const title = selection.label !== '' ? selection.label : firstLineOf(selection.summary) || defaultLabel(t, selection.kind)
  const summary = selection.summary !== '' && selection.summary !== title ? selection.summary : ''
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState('')
  const [copyImageState, setCopyImageState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const sourceUrl = purImageSourceUrl(selection.imageSource ?? selection.imageDataURL)
  const resolution = useImageResolution(selection.kind === 'image' ? sourceUrl : undefined)
  const group = purSelectionGroupLabel(selection, { topLevel: t('purRailTopLevel'), unnamedGroup: t('purRailUntitledGroup') })
  const openRight = selection.openRight
  const external = openRight !== undefined && isExternalPurTarget(openRight)
  return (
    <article
      className="ov-pur-rail-card"
      data-ov-pur-selection-item="true"
      data-element-id={selection.id}
      data-kind={selection.kind}
    >
      <div className="ov-pur-rail-card-head">
        <span className="ov-pur-rail-kind">{kindLabel}</span>
        {selection.locked ? <span className="ov-pur-rail-lock">{t('purRailLocked')}</span> : null}
      </div>
      {renaming
        ? (
          <form
            className="ov-pur-rail-rename"
            onSubmit={(event) => {
              event.preventDefault()
              renamePurElement(path, selection.id, draft.trim())
              setRenaming(false)
            }}
          >
            <input
              className="ov-pur-rail-rename-input"
              data-ov-pur-rename-input="true"
              value={draft}
              aria-label={t('rename')}
              autoFocus
              onChange={(event) => { setDraft(event.target.value) }}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setRenaming(false)
                }
              }}
            />
            <button type="submit" className="ov-pur-rail-action ov-pur-rail-action-primary" data-ov-pur-rename-save="true">
              {t('save')}
            </button>
            <button
              type="button"
              className="ov-pur-rail-action"
              data-ov-pur-rename-cancel="true"
              onClick={() => { setRenaming(false) }}
            >
              {t('cancel')}
            </button>
          </form>
        )
        : <div className="ov-pur-rail-title" data-ov-pur-selection-title="true">{title}</div>}
      {summary === '' ? null : <div className="ov-pur-rail-summary" data-ov-pur-selection-summary="true">{summary}</div>}
      <dl className="ov-pur-rail-meta">
        {selection.kind === 'line' ? null : <MetaRow label={t('purRailFieldSize')} value={`${selection.w} × ${selection.h}`} />}
        <MetaRow label={t('purRailFieldGroup')} value={group} />
        {selection.kind === 'image' ? (
          <>
            <MetaRow label={t('purRailFieldFile')} value={selection.filename ?? t('purRailUnknown')} />
            <MetaRow
              label={t('purRailFieldSource')}
              value={selection.imageSource ?? (selection.imageInline === true ? t('purRailInlineImage') : t('purRailUnknown'))}
            />
            <MetaRow
              label={t('purRailFieldResolution')}
              value={resolution === undefined ? t('purRailUnknown') : `${resolution.w} × ${resolution.h}`}
            />
          </>
        ) : null}
        {selection.kind === 'group' ? (
          <MetaRow
            label={t('purRailFieldSummary')}
            value={t('purRailGroupChildren')
              .replace('{children}', String(selection.childCount ?? 0))
              .replace('{images}', String(selection.imageCount ?? 0))}
          />
        ) : null}
        {selection.link === undefined ? null : <MetaRow label={t('purRailFieldLink')} value={selection.link} />}
      </dl>
      <div className="ov-pur-rail-actions">
        {selection.kind === 'line'
          ? null
          : (
            <button
              type="button"
              className="ov-pur-rail-action ov-pur-rail-action-primary"
              data-ov-pur-action="locate"
              onClick={() => { focusPurElement(path, selection.id) }}
            >
              {t('purRailActionLocate')}
            </button>
          )}
        <button
          type="button"
          className="ov-pur-rail-action"
          data-ov-pur-action="copy"
          onClick={() => { onCopy(selection.id, formatPurSelectionInfo(selection, kindLabel, copyLabels)) }}
        >
          {copied ? t('purRailActionCopied') : t('purRailActionCopyInfo')}
        </button>
        {selection.kind === 'image' && !renaming
          ? (
            <button
              type="button"
              className="ov-pur-rail-action"
              data-ov-pur-action="rename"
              onClick={() => {
                setDraft(title === defaultLabel(t, selection.kind) ? '' : title)
                setRenaming(true)
              }}
            >
              {t('rename')}
            </button>
          )
          : null}
        {selection.kind === 'image'
          ? (
            <button
              type="button"
              className="ov-pur-rail-action"
              data-ov-pur-action="copy-image"
              onClick={() => {
                void copyPurImagesToClipboard([{
                  ...(selection.imageSource === undefined ? {} : { original: selection.imageSource }),
                  ...(selection.imageDataURL === undefined ? {} : { dataURL: selection.imageDataURL }),
                }]).then((result) => {
                  setCopyImageState(result.copied > 0 ? 'copied' : 'failed')
                })
              }}
            >
              {copyImageState === 'copied'
                ? t('purRailActionCopyImageDone')
                : copyImageState === 'failed' ? t('purRailActionCopyImageFailed') : t('purRailActionCopyImage')}
            </button>
          )
          : null}
        {openRight === undefined ? null : external ? (
          <button
            type="button"
            className="ov-pur-rail-action"
            data-ov-pur-action="open-external"
            onClick={() => { window.open(openRight, '_blank', 'noopener,noreferrer') }}
          >
            {t('purRailActionOpenExternal')}
          </button>
        ) : (
          <button
            type="button"
            className="ov-pur-rail-action"
            data-ov-pur-action="open-right"
            onClick={() => { onOpenRight(openRight) }}
          >
            {t('purRailActionOpenRight')}
          </button>
        )}
      </div>
    </article>
  )
}

/** The inspector section: canvas overview plus the selected elements. */
function PurSelectionSection({
  t, path, snapshot, kindLabels, copyLabels, onOpenRight,
}: SectionProps & {
  readonly copyLabels: PurSelectionInfoCopy
  readonly onOpenRight: (target: string) => void
}): JSX.Element {
  const { copiedId, copy } = useCopyFeedback()
  const shown = snapshot.selection.slice(0, PUR_RAIL_SELECTION_LIMIT)
  const hidden = snapshot.selection.length - shown.length
  const overview = t('purRailSummary')
    .replace('{elements}', String(snapshot.counts.elements))
    .replace('{images}', String(snapshot.counts.images))
    .replace('{groups}', String(snapshot.counts.groups))
  return (
    <div className={css.panel} data-ov-pur-section="selection">
      <div className="ov-pur-rail-stats" data-ov-pur-overview="true">{overview}</div>
      {shown.length === 0
        ? (
          <div className="ov-pur-rail-empty" data-ov-pur-selection-empty="true">
            {t('purRailNoSelection')}
            <div className="ov-pur-rail-empty-hint">{t('purRailNoSelectionHint')}</div>
          </div>
        )
        : shown.map(selection => (
          <PurSelectionCard
            key={selection.id}
            t={t}
            path={path}
            kindLabels={kindLabels}
            copyLabels={copyLabels}
            selection={selection}
            copied={copiedId === selection.id}
            onCopy={copy}
            onOpenRight={onOpenRight}
          />
        ))}
      {hidden > 0
        ? <div className="ov-pur-rail-empty" data-ov-pur-selection-more="true">{t('purRailMoreSelection').replace('{count}', String(hidden))}</div>
        : null}
    </div>
  )
}

/** The board outline: groups and cards in document order with a search box. */
function PurOutlineSection({
  t, path, snapshot, kindLabels, query, onQuery,
}: SectionProps & {
  readonly query: string
  readonly onQuery: (value: string) => void
}): JSX.Element {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const rows = useMemo(
    () => visiblePurOutline(snapshot.outline, collapsed, query, { kindLabels }),
    [snapshot.outline, collapsed, query, kindLabels],
  )
  const selected = useMemo(() => new Set(snapshot.selectedIds), [snapshot.selectedIds])
  const toggle = useCallback((id: string) => {
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  return (
    <div className={css.panel} data-ov-pur-section="outline">
      <input
        className="ov-pur-rail-search"
        data-ov-pur-search="outline"
        type="search"
        value={query}
        onChange={(event) => { onQuery(event.target.value) }}
        placeholder={t('purRailSearchPlaceholder')}
        aria-label={t('purRailSearch')}
      />
      {snapshot.outline.length === 0
        ? <div className="ov-pur-rail-empty" data-ov-pur-outline-empty="true">{t('purRailEmptyCanvas')}</div>
        : rows.length === 0
          ? <div className="ov-pur-rail-empty" data-ov-pur-outline-nomatch="true">{t('purRailNoMatch')}</div>
          : (
            <div className="ov-pur-rail-outline" data-ov-pur-outline="true">
              {rows.map((row) => {
                const isSelected = selected.has(row.id)
                const label = row.label !== '' ? row.label : defaultLabel(t, row.kind)
                const hasChildren = row.kind === 'group' && row.childCount > 0
                const isCollapsed = collapsed.has(row.id)
                return (
                  <div
                    key={row.id}
                    className={`ov-pur-rail-row${isSelected ? ' ov-pur-rail-active' : ''}`}
                    style={{ paddingLeft: `${row.depth * 12}px` }}
                    data-ov-pur-outline-item="true"
                    data-element-id={row.id}
                    data-kind={row.kind}
                    data-depth={row.depth}
                    data-selected={isSelected ? 'true' : undefined}
                  >
                    {hasChildren
                      ? (
                        <button
                          type="button"
                          className="ov-pur-rail-caret"
                          data-ov-pur-outline-toggle="true"
                          aria-expanded={!isCollapsed}
                          aria-label={isCollapsed ? t('purRailExpandGroup') : t('purRailCollapseGroup')}
                          onClick={() => { toggle(row.id) }}
                        >
                          {isCollapsed ? '▸' : '▾'}
                        </button>
                      )
                      : <span className="ov-pur-rail-caret ov-pur-rail-caret-empty" aria-hidden="true" />}
                    <button
                      type="button"
                      className="ov-pur-rail-row-label"
                      data-ov-pur-outline-label="true"
                      title={row.summary !== '' ? row.summary : label}
                      onClick={() => { focusPurElement(path, row.id) }}
                    >
                      <span className="ov-pur-rail-row-text">{label}</span>
                      {row.kind === 'group' && row.imageCount > 0
                        ? <span className={css.tabCount}>{row.imageCount}</span>
                        : null}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
    </div>
  )
}

/** The image materials list: lazy thumbnails, names, group and card size. */
function PurImagesSection({
  t, path, snapshot, kindLabels, query, onQuery,
}: SectionProps & {
  readonly query: string
  readonly onQuery: (value: string) => void
}): JSX.Element {
  const images = useMemo(() => filterPurImages(snapshot.images, query, { kindLabels }), [snapshot.images, query, kindLabels])
  const selected = useMemo(() => new Set(snapshot.selectedIds), [snapshot.selectedIds])
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const markFailed = useCallback((id: string) => {
    setFailed((previous) => {
      if (previous.has(id)) return previous
      const next = new Set(previous)
      next.add(id)
      return next
    })
  }, [])
  return (
    <div className={css.panel} data-ov-pur-section="images">
      <input
        className="ov-pur-rail-search"
        data-ov-pur-search="images"
        type="search"
        value={query}
        onChange={(event) => { onQuery(event.target.value) }}
        placeholder={t('purRailSearchPlaceholder')}
        aria-label={t('purRailSearch')}
      />
      {snapshot.images.length === 0
        ? <div className="ov-pur-rail-empty" data-ov-pur-images-empty="true">{t('purRailEmptyImages')}</div>
        : images.length === 0
          ? <div className="ov-pur-rail-empty" data-ov-pur-images-nomatch="true">{t('purRailNoMatch')}</div>
          : (
            <div className="ov-pur-rail-images" data-ov-pur-images="true">
              {images.map((image) => {
                const isSelected = selected.has(image.id)
                const source = purThumbUrl(image)
                const name = image.label !== '' ? image.label : image.filename !== '' ? image.filename : t('purRailImage')
                const groupMeta = image.groupLabel === undefined
                  ? ''
                  : `${image.groupLabel === '' ? t('purRailUntitledGroup') : image.groupLabel} · `
                return (
                  <button
                    key={image.id}
                    type="button"
                    className={`ov-pur-rail-image${isSelected ? ' ov-pur-rail-active' : ''}`}
                    data-ov-pur-image-item="true"
                    data-element-id={image.id}
                    data-selected={isSelected ? 'true' : undefined}
                    title={name}
                    onClick={() => { focusPurElement(path, image.id) }}
                  >
                    <span className="ov-pur-rail-thumb" data-ov-pur-image-thumb="true">
                      {source === undefined || failed.has(image.id)
                        ? <span className="ov-pur-rail-thumb-fallback" aria-hidden="true">▧</span>
                        : (
                          <img
                            src={source}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            onError={() => { markFailed(image.id) }}
                          />
                        )}
                    </span>
                    <span className="ov-pur-rail-image-text">
                      <span className="ov-pur-rail-image-name">{name}</span>
                      <span className="ov-pur-rail-image-meta">{`${groupMeta}${image.w} × ${image.h}`}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
    </div>
  )
}

/** Image preview with fit-width default and zoom buttons. */
function PurPreviewImage({
  t, target, image,
}: {
  readonly t: Translate
  readonly target: string
  readonly image: PurInspectionImage | undefined
}): JSX.Element {
  const [zoom, setZoom] = useState(100)
  const [failed, setFailed] = useState(false)
  const [size, setSize] = useState<PurImageSize | undefined>()
  const source = purImageSourceUrl(target)
  const fallback = image?.filename !== undefined && image.filename !== ''
    ? image.filename
    : image?.label !== undefined && image.label !== ''
      ? image.label
      : targetTitle(target)
  return (
    <div className="ov-pur-rail-preview-media" data-ov-pur-preview-image="true" data-ov-pur-preview-image-target={target}>
      <div className="ov-pur-rail-preview-tools">
        <button
          type="button"
          className={css.button}
          data-ov-pur-preview-zoom="out"
          aria-label={t('purRailPreviewZoomOut')}
          onClick={() => { setZoom(value => Math.max(10, value - 25)) }}
        >
          −
        </button>
        <span className="ov-pur-rail-preview-zoom" data-ov-pur-preview-zoom-label="true">{zoom}%</span>
        <button
          type="button"
          className={css.button}
          data-ov-pur-preview-zoom="in"
          aria-label={t('purRailPreviewZoomIn')}
          onClick={() => { setZoom(value => Math.min(400, value + 25)) }}
        >
          +
        </button>
        <button type="button" className={css.button} data-ov-pur-preview-zoom="fit" onClick={() => { setZoom(100) }}>
          {t('purRailPreviewFit')}
        </button>
      </div>
      <div className="ov-pur-rail-preview-frame">
        {source === undefined || failed
          ? <div className="ov-pur-rail-empty" data-ov-pur-preview-error="true">{t('purRailImageFailed')}</div>
          : (
            <img
              className="ov-pur-rail-preview-img"
              data-ov-pur-preview-img="true"
              src={source}
              alt={fallback}
              draggable={false}
              style={{ width: `${zoom}%` }}
              onLoad={(event) => {
                const element = event.currentTarget
                if (element.naturalWidth > 0 && element.naturalHeight > 0) {
                  setSize({ w: element.naturalWidth, h: element.naturalHeight })
                }
              }}
              onError={() => { setFailed(true) }}
            />
          )}
      </div>
      <dl className="ov-pur-rail-meta" data-ov-pur-preview-meta="true">
        <MetaRow label={t('purRailFieldFile')} value={fallback} />
        {image === undefined ? null : <MetaRow label={t('purRailFieldSize')} value={`${image.w} × ${image.h}`} />}
        <MetaRow
          label={t('purRailFieldResolution')}
          value={size === undefined ? t('purRailUnknown') : `${size.w} × ${size.h}`}
        />
      </dl>
    </div>
  )
}

/** Load state of the read-only note preview. */
type NotePreviewState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly note: NoteDto }
  | { readonly status: 'error'; readonly message: string }

/** Read-only note preview: title, path and rendered Markdown body. */
function PurPreviewNote({
  t, labels, target,
}: {
  readonly t: Translate
  readonly labels: MarkdownLabels
  readonly target: string
}): JSX.Element {
  const [state, setState] = useState<NotePreviewState>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    void fetchNote(target)
      .then((note) => {
        if (!cancelled) setState({ status: 'ready', note })
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setState({ status: 'error', message: cause instanceof Error ? cause.message : String(cause) })
        }
      })
    return () => {
      cancelled = true
    }
  }, [target])
  if (state.status === 'loading') {
    return <div className="ov-pur-rail-preview-body" data-ov-pur-preview-loading="true">{t('purRailPreviewLoading')}</div>
  }
  if (state.status === 'error') {
    return (
      <div className="ov-pur-rail-preview-body" data-ov-pur-preview-error="true">
        <div className="ov-pur-rail-empty">{t('purRailPreviewFailed').replace('{error}', state.message)}</div>
      </div>
    )
  }
  const note = state.note
  return (
    <div className="ov-pur-rail-preview-body" data-ov-pur-preview-note="true">
      <div className="ov-pur-rail-preview-note-title" data-ov-pur-preview-note-title="true">{note.title}</div>
      <div className="ov-pur-rail-preview-note-path">{note.path}</div>
      <div className={`${css.document} ov-pur-rail-preview-note-body`} data-ov-pur-preview-note-body="true">
        <MarkdownDelegateProvider
          openExternalLink={(href) => {
            if (/^https?:/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer')
          }}
        >
          <MarkdownText text={note.content} labels={labels} />
        </MarkdownDelegateProvider>
      </div>
    </div>
  )
}

/** The rail preview area: back button, target title and open-in-main action. */
function PurPreviewView({
  t, labels, path, preview, snapshot, onClosePreview,
}: {
  readonly t: Translate
  readonly labels: MarkdownLabels
  readonly path: string
  readonly preview: PurRailPreview
  readonly snapshot: PurInspectionSnapshot | undefined
  readonly onClosePreview: () => void
}): JSX.Element {
  const openPath = purPreviewOpenPath(preview.target)
  const image = preview.kind === 'image'
    ? snapshot?.images.find(candidate => candidate.original === preview.target || candidate.thumb === preview.target || candidate.link === preview.target)
    : undefined
  // The hit element that opened this preview stays selected while the preview
  // is the rail's only body, so the locate action can return to it.
  const origin = snapshot?.selection.find(entry => entry.openRight === preview.target)
  const locateId = origin?.id ?? image?.id
  const fallback = targetTitle(preview.target)
  const title = preview.kind === 'image'
    ? (image?.label !== undefined && image.label !== '' ? image.label : image?.filename !== undefined && image.filename !== '' ? image.filename : fallback || t('purRailPreviewImage'))
    : preview.kind === 'note'
      ? (fallback || t('purRailPreviewNote'))
      : (fallback || t('purRailPreviewTitle'))
  return (
    <div
      className="ov-pur-rail-preview"
      data-ov-pur-preview="true"
      data-ov-pur-preview-kind={preview.kind}
      data-ov-pur-preview-target={preview.target}
    >
      <div className="ov-pur-rail-preview-head">
        <button
          type="button"
          className={css.button}
          data-ov-pur-preview-back="true"
          aria-label={t('purRailPreviewBack')}
          onClick={onClosePreview}
        >
          ← {t('purRailPreviewBack')}
        </button>
        <span className="ov-pur-rail-preview-title" data-ov-pur-preview-title="true" title={preview.target}>{title}</span>
      </div>
      {locateId === undefined
        ? null
        : (
          <div className="ov-pur-rail-preview-locate" data-ov-pur-preview-locate-row="true">
            <button
              type="button"
              className="ov-pur-rail-action ov-pur-rail-action-primary"
              data-ov-pur-preview-locate="true"
              onClick={() => {
                focusPurElement(path, locateId)
                onClosePreview()
              }}
            >
              {t('purRailActionLocate')}
            </button>
          </div>
        )}
      {preview.kind === 'image'
        ? <PurPreviewImage key={preview.target} t={t} target={preview.target} image={image} />
        : preview.kind === 'note'
          ? <PurPreviewNote key={openPath} t={t} labels={labels} target={openPath} />
          : (
            <div className="ov-pur-rail-preview-body" data-ov-pur-preview-unsupported="true">
              <div className="ov-pur-rail-empty">
                {t('purRailPreviewUnsupported')}
                <div className="ov-pur-rail-empty-hint">{preview.target}</div>
              </div>
            </div>
          )}
    </div>
  )
}

/**
 * Render the canvas rail: section tabs, the active section, or the preview
 * area while a target is open on the right.
 * @param props - translator, labels, canvas path, preview binding and drawer class.
 */
export function PurRail({
  t, labels, path, preview, onClosePreview, onOpenRight, className,
}: PurRailProps): JSX.Element {
  const [section, setSection] = useState<PurRailSection>('selection')
  // The outline and image tabs filter independently; a query typed for one
  // list must not hide the rows of the other when switching tabs.
  const [outlineQuery, setOutlineQuery] = useState('')
  const [imageQuery, setImageQuery] = useState('')
  const snapshot = useSyncExternalStore(
    subscribePurInspection,
    useCallback(() => getPurInspectionSnapshot(path), [path]),
    () => undefined,
  )
  const kindLabels = useKindLabels(t)
  const copyLabels = useCopyLabels(t)
  const tabs: readonly { readonly id: PurRailSection; readonly label: string; readonly count: number }[] = [
    { id: 'selection', label: t('purRailTabSelection'), count: snapshot?.selection.length ?? 0 },
    { id: 'outline', label: t('purRailTabOutline'), count: 0 },
    { id: 'images', label: t('purRailTabImages'), count: snapshot?.counts.images ?? 0 },
  ]
  return (
    <aside
      className={`${css.rail} ov-pur-rail ${className ?? ''}`.trim()}
      data-ov-pur-rail={path}
      data-ov-pur-ready={snapshot === undefined ? undefined : 'true'}
      data-ov-pur-preview-open={preview === undefined ? undefined : 'true'}
    >
      {preview === undefined ? (
        <>
          <nav className={css.tabs} aria-label={t('purRailAria')} data-ov-pur-tabs="true">
            {tabs.map(tab => (
              <button
                key={tab.id}
                type="button"
                className={`${css.tab} ${tab.id === section ? css.active : ''}`}
                aria-pressed={tab.id === section}
                data-ov-pur-tab={tab.id}
                onClick={() => { setSection(tab.id) }}
              >
                {tab.label}
                {tab.count > 0 ? <span className={css.tabCount}>{tab.count}</span> : null}
              </button>
            ))}
          </nav>
          {snapshot === undefined
            ? (
              <div className={css.panel} data-ov-pur-loading="true" data-ov-pur-loading-section={section}>
                <div className="ov-pur-rail-empty">{t('purRailLoading')}</div>
              </div>
            )
            : section === 'selection'
              ? (
                <PurSelectionSection
                  t={t}
                  path={path}
                  snapshot={snapshot}
                  kindLabels={kindLabels}
                  copyLabels={copyLabels}
                  onOpenRight={onOpenRight}
                />
              )
              : section === 'outline'
                ? (
                  <PurOutlineSection
                    t={t}
                    path={path}
                    snapshot={snapshot}
                    kindLabels={kindLabels}
                    query={outlineQuery}
                    onQuery={setOutlineQuery}
                  />
                )
                : (
                  <PurImagesSection
                    t={t}
                    path={path}
                    snapshot={snapshot}
                    kindLabels={kindLabels}
                    query={imageQuery}
                    onQuery={setImageQuery}
                  />
                )}
        </>
      ) : (
        <PurPreviewView
          t={t}
          labels={labels}
          path={path}
        preview={preview}
        snapshot={snapshot}
        onClosePreview={onClosePreview}
      />
      )}
    </aside>
  )
}
