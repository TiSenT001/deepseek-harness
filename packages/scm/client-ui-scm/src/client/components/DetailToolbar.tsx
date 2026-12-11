/** Detail toolbar: tab menu, change navigation, and the maximize toggle. */

import type { ReactNode, Ref } from 'react'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import { IconChevronDownOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { IconScmDiffNext, IconScmDiffPrev, IconScmMaximize } from '../icons.tsx'
import { ACTION, COUNT_BADGE, ICON_ACTION } from '../styles.ts'
import type { Translate } from '../translate.ts'
import type { ScmTab } from '../hooks/useSelection.ts'

/** Everything the detail toolbar reads and the navigation it starts. */
export interface DetailToolbarProps {
  readonly t: Translate
  readonly tab: ScmTab
  readonly tabIcon: ReactNode
  readonly changesCount: number
  readonly behind: number
  readonly tabMenuItems: readonly MenuEntry[]
  readonly tabMenuOpen: boolean
  readonly onTabMenuOpen: (open: boolean) => void
  readonly onSelectTab: (id: string) => void
  readonly changeDiffOpen: boolean
  readonly onPrevChange: () => void
  readonly onNextChange: () => void
  readonly detailMax: boolean
  readonly onToggleMax: () => void
  readonly toolbarRef: Ref<HTMLDivElement>
}

/**
 * Render the detail toolbar.
 * @param props - current tab, navigation state, and the toolbar actions.
 * @returns the toolbar.
 */
export function DetailToolbar(props: DetailToolbarProps): ReactNode {
  const {
    t, tab, tabIcon, changesCount, behind, tabMenuItems, tabMenuOpen, onTabMenuOpen, onSelectTab,
    changeDiffOpen, onPrevChange, onNextChange, detailMax, onToggleMax, toolbarRef,
  } = props
  return (
    <div ref={toolbarRef} style={{
      display: 'flex',
      gap: 6,
      alignItems: 'center',
      flexWrap: 'wrap',
      flexShrink: 0,
      position: 'sticky',
      top: 0,
      zIndex: 1,
      margin: '-10px -10px 0',
      padding: '10px 10px 6px',
      background: 'var(--dsw-alias-bg-base)',
      borderBottom: '1px solid var(--dsw-alias-border-l1)',
    }}>
      <Menu
        open={tabMenuOpen}
        portal
        anchor={(
          <button
            type="button"
            style={ACTION}
            title={t('layout.tabs')}
            onClick={() => { onTabMenuOpen(!tabMenuOpen) }}
          >
            {tabIcon}
            {t(`tab.${tab}`)}
            {tab === 'pending' && changesCount > 0 && <span style={COUNT_BADGE}>{changesCount}</span>}
            {tab === 'incoming' && behind > 0 && <span style={COUNT_BADGE}>{behind}</span>}
            <IconChevronDownOutlineRegular size={12} />
          </button>
        )}
        items={tabMenuItems}
        selectedId={tab}
        onSelect={(id) => {
          onTabMenuOpen(false)
          onSelectTab(id)
        }}
        onClose={() => { onTabMenuOpen(false) }}
        minWidthFromAnchor
      />
      <span style={{ flex: 1 }} />
      {changeDiffOpen && (
        <>
          <button
            type="button"
            style={ICON_ACTION}
            title={t('nav.prevChange')}
            aria-label={t('nav.prevChange')}
            onClick={onPrevChange}
          >
            <IconScmDiffPrev size={14} />
          </button>
          <button
            type="button"
            style={ICON_ACTION}
            title={t('nav.nextChange')}
            aria-label={t('nav.nextChange')}
            onClick={onNextChange}
          >
            <IconScmDiffNext size={14} />
          </button>
        </>
      )}
      <button
        type="button"
        style={ICON_ACTION}
        title={t(detailMax ? 'detail.restore' : 'detail.maximize')}
        aria-label={t(detailMax ? 'detail.restore' : 'detail.maximize')}
        aria-pressed={detailMax}
        onClick={onToggleMax}
      >
        <IconScmMaximize size={14} />
      </button>
    </div>
  )
}
