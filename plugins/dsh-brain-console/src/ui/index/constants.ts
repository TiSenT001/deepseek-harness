/** 索引对话框的标签常量与数字格式化。 */

/** 四个标签页的稳定键。 */
export const TAB_KEYS = ['overview', 'chunks', 'crons', 'embed'] as const

export type TabKey = typeof TAB_KEYS[number]

/** 标签文案。 */
export const TAB_LABELS: Record<TabKey, string> = {
  overview: '概览',
  chunks: '分块',
  crons: '定时任务',
  embed: '手动补嵌',
}

/** localStorage 里记住上次标签的键。 */
const TAB_STORAGE_KEY = 'brain.index.tab.v1'

/** 读取上次停留的标签；没有记录或读取失败时回到概览。 */
export function readStoredTab(): TabKey {
  try {
    const raw = window.localStorage.getItem(TAB_STORAGE_KEY)
    if (raw !== null && (TAB_KEYS as readonly string[]).includes(raw)) return raw as TabKey
  } catch {
    // localStorage 被禁用（隐私模式/权限）时用默认页
  }
  return 'overview'
}

/** 记住上次停留的标签。 */
export function storeTab(tab: TabKey): void {
  try {
    window.localStorage.setItem(TAB_STORAGE_KEY, tab)
  } catch {
    // 隐私模式下写入失败不影响本次使用
  }
}

/** 把可能为空的数值格式化成「—」。 */
export function num(value: number | null | undefined, suffix = ''): string {
  return value === null || value === undefined ? '—' : `${value}${suffix}`
}
