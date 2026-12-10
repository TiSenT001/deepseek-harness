/**
 * 控制台样式表：拆分后的 CSS 片段按原顺序拼接，挂载时文本注入 <head>。
 *
 * 片段位于 ./styles/ 下，按 base → panel → trend → graph → settings → cards → dialogs → log → responsive
 * 的顺序拼接；调整顺序前先确认选择器覆盖关系。
 */
import { base } from './styles/base.ts'
import { panel } from './styles/panel.ts'
import { trend } from './styles/trend.ts'
import { graph } from './styles/graph.ts'
import { settings } from './styles/settings.ts'
import { cards } from './styles/cards.ts'
import { dialogs } from './styles/dialogs.ts'
import { log } from './styles/log.ts'
import { responsive } from './styles/responsive.ts'

const STYLE_ID = 'dsh-brain-console-styles'

const STYLES = '\n' + [
  base,
  panel,
  trend,
  graph,
  settings,
  cards,
  dialogs,
  log,
  responsive,
].join('\n') + '\n'

/**
 * 注入控制台样式表。已有同 id 的元素时改写其内容，HMR 重新求值也会带上新样式。
 */
export function ensureConsoleStyles(): void {
  if (typeof document === 'undefined') return
  const existing = document.getElementById(STYLE_ID)
  if (existing instanceof HTMLStyleElement) {
    existing.textContent = STYLES
    return
  }
  const element = document.createElement('style')
  element.id = STYLE_ID
  element.textContent = STYLES
  document.head.append(element)
}
