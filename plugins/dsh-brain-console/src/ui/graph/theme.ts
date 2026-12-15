/**
 * 图谱共享的节点类型、关系类型与层级标签。
 *
 * 颜色用固定色阶而不是主题令牌：浅色主题的品牌色接近纯黑，无法区分类型；
 * 固定色在明暗两套主题下都能保持可辨识度。
 */

/** 一个类型/关系的展示项：后端原始值、中文标签与固定颜色。 */
export interface GraphTypeItem {
  key: string
  label: string
  color: string
}

/** 后端节点类型；顺序即筛选面板与图例顺序。 */
export const NODE_TYPE_ITEMS: readonly GraphTypeItem[] = [
  { key: 'concept', label: '概念', color: '#7aa2ff' },
  { key: 'note', label: '笔记', color: '#a78bfa' },
  { key: 'code', label: '代码', color: '#3fb950' },
  { key: 'entity', label: '实体', color: '#22d3ee' },
  { key: 'event', label: '事件', color: '#f472b6' },
  { key: 'thought', label: '思考', color: '#fbbf24' },
  { key: 'induced', label: '归纳', color: '#38bdf8' },
  { key: 'asset', label: '资产', color: '#94a3b8' },
  { key: 'identity', label: '身份', color: '#fb923c' },
  { key: 'data', label: '数据', color: '#2dd4bf' },
  { key: 'dcc', label: 'DCC', color: '#c084fc' },
  { key: 'exp', label: '实验', color: '#facc15' },
  { key: 'run', label: '运行', color: '#4ade80' },
]

/** 未登记类型的回退色。 */
export const OTHER_COLOR = '#8b8b96'

/** 后端关系类型；顺序即筛选面板与图例顺序。 */
export const RELATION_ITEMS: readonly GraphTypeItem[] = [
  { key: 'RELATED_TO', label: '相关', color: '#8b8b96' },
  { key: 'DEPENDS_ON', label: '依赖', color: '#4d6bfe' },
  { key: 'ANALOGOUS_TO', label: '类比', color: '#c084fc' },
  { key: 'LEADS_TO', label: '导向', color: '#3fb950' },
  { key: 'CAUSED', label: '因果', color: '#f97316' },
  { key: 'SUPPORTS', label: '支持', color: '#22d3ee' },
  { key: 'BRIDGE', label: '星系桥接', color: '#7c8598' },
]

/** 未登记关系的回退色。 */
export const OTHER_RELATION_COLOR = '#6b6b78'

/** 默认关系：后端缺省时按「相关」处理。 */
export const DEFAULT_RELATION = 'RELATED_TO'

/** 关系是否有方向；对称关系画成无箭头连线。 */
const DIRECTED_RELATIONS = new Set(['DEPENDS_ON', 'LEADS_TO', 'CAUSED', 'SUPPORTS'])

/**
 * 节点类型的中文标签；未知类型原样返回。
 * @param type - 后端返回的原始类型
 * @returns 展示用标签
 */
export function typeLabel(type: string): string {
  return NODE_TYPE_ITEMS.find((item) => item.key === type)?.label ?? (type.length === 0 ? '未知' : type)
}

/**
 * 节点类型的固定颜色；未知类型用回退色。
 * @param type - 后端返回的原始类型
 * @returns CSS 颜色
 */
export function typeColor(type: string): string {
  return NODE_TYPE_ITEMS.find((item) => item.key === type)?.color ?? OTHER_COLOR
}

/**
 * 关系类型的稳定键：大写成后端枚举，缺失时按默认关系处理。
 * @param type - 边上的关系类型
 * @returns 用于筛选与配色的键
 */
export function relationKey(type: string | null | undefined): string {
  if (type === null || type === undefined || type.length === 0) return DEFAULT_RELATION
  return type.toUpperCase()
}

/**
 * 关系类型的中文标签；未知关系原样返回。
 * @param type - 边上的关系类型
 * @returns 展示用标签
 */
export function relationLabel(type: string | null | undefined): string {
  const key = relationKey(type)
  return RELATION_ITEMS.find((item) => item.key === key)?.label ?? key
}

/**
 * 关系类型的固定颜色。
 * @param type - 边上的关系类型
 * @returns CSS 颜色
 */
export function relationColor(type: string | null | undefined): string {
  const key = relationKey(type)
  return RELATION_ITEMS.find((item) => item.key === key)?.color ?? OTHER_RELATION_COLOR
}

/**
 * 关系是否有方向；只有方向性关系画箭头。
 * @param type - 边上的关系类型
 * @returns 是否按 source → target 表示方向
 */
export function relationDirected(type: string | null | undefined): boolean {
  return DIRECTED_RELATIONS.has(relationKey(type))
}

const TIER_LABELS: Readonly<Record<string, string>> = {
  core: '核心',
  peripheral: '外围',
  working: '工作区',
}

/**
 * 边层级的中文标签；未知层级原样返回。
 * @param tier - 边上的层级
 * @returns 展示用标签
 */
export function tierLabel(tier: string | null | undefined): string {
  if (tier === null || tier === undefined || tier.length === 0) return '未分层'
  return TIER_LABELS[tier] ?? tier
}

const STATE_LABELS: Readonly<Record<string, string>> = {
  discovered: '已发现',
  learning: '学习中',
  mastered: '已掌握',
  dormant: '休眠',
}

/**
 * 节点状态的中文标签；未知状态原样返回。
 * @param state - 后端返回的状态
 * @returns 展示用标签
 */
export function stateLabel(state: string | null | undefined): string {
  if (state === null || state === undefined || state.length === 0) return '未标注'
  return STATE_LABELS[state] ?? state
}

/**
 * 掌握度展示文本。
 * @param mastery - 后端返回的掌握度
 * @returns 数值或占位符
 */
export function masteryText(mastery: number | null | undefined): string {
  return typeof mastery === 'number' && Number.isFinite(mastery) ? String(mastery) : '—'
}
