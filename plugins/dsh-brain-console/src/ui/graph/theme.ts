/** 图谱共享的节点类型标签与颜色分桶。 */

/** 类型筛选/图例顺序。 */
export const TYPE_ITEMS: { key: string; label: string }[] = [
  { key: 'concept', label: '概念' },
  { key: 'note', label: '笔记' },
  { key: 'code', label: '代码' },
  { key: 'other', label: '其他' },
]

/** 类型的中文标签；未知类型原样返回。 */
export function typeLabel(type: string): string {
  return TYPE_ITEMS.find((item) => item.key === type)?.label ?? type
}

/** 把节点类型折进四个筛选桶。 */
export function typeBucket(type: string): 'concept' | 'note' | 'code' | 'other' {
  if (type === 'concept' || type === 'note' || type === 'code') return type
  return 'other'
}
