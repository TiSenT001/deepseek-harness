/** 图谱筛选浮层：节点类型、关系类型、网络与采样参数，同时充当颜色图例。 */
import { GraphPopover } from './GraphPopover.tsx'
import { GraphRange } from './GraphRange.tsx'
import { FilterIcon } from './icons.tsx'
import { DENSITY_OPTIONS, MIN_WEIGHT_RANGE, type GraphSettings } from './settings.ts'
import {
  NODE_TYPE_ITEMS, RELATION_ITEMS, relationColor, typeColor,
} from './theme.ts'

export interface GraphFilterMenuProps {
  /** 全部采样里的节点类型计数。 */
  typeCounts: Readonly<Record<string, number>>
  /** 全部采样里的关系类型计数。 */
  relationCounts: Readonly<Record<string, number>>
  networkCounts: readonly { name: string; count: number }[]
  selectedTypes: ReadonlySet<string>
  selectedRelations: ReadonlySet<string>
  selectedNetworks: ReadonlySet<string>
  onToggleType: (key: string) => void
  onToggleRelation: (key: string) => void
  onToggleNetwork: (name: string) => void
  onClear: () => void
  settings: GraphSettings
  onDensity: (density: number) => void
  onMinWeight: (weight: number) => void
}

/** 有计数的节点类型；未登记的新类型追加在末尾。 */
function nodeTypeChips(typeCounts: Readonly<Record<string, number>>): { key: string; label: string; color: string }[] {
  const items = NODE_TYPE_ITEMS
    .filter((item) => (typeCounts[item.key] ?? 0) > 0)
    .map((item) => ({ key: item.key, label: item.label, color: item.color }))
  for (const [key, count] of Object.entries(typeCounts)) {
    if (count <= 0 || NODE_TYPE_ITEMS.some((item) => item.key === key)) continue
    items.push({ key, label: key, color: typeColor(key) })
  }
  return items
}

/** 有计数的关系类型；未登记的新关系追加在末尾。 */
function relationChips(relationCounts: Readonly<Record<string, number>>): { key: string; label: string; color: string }[] {
  const items = RELATION_ITEMS
    .filter((item) => (relationCounts[item.key] ?? 0) > 0)
    .map((item) => ({ key: item.key, label: item.label, color: item.color }))
  for (const [key, count] of Object.entries(relationCounts)) {
    if (count <= 0 || RELATION_ITEMS.some((item) => item.key === key)) continue
    items.push({ key, label: key, color: relationColor(key) })
  }
  return items
}

/**
 * 渲染筛选入口与面板。
 * @param props - 计数、选中集与回调
 * @returns 筛选浮层
 */
export function GraphFilterMenu(props: GraphFilterMenuProps): JSX.Element {
  const {
    typeCounts, relationCounts, networkCounts, selectedTypes, selectedRelations, selectedNetworks,
    onToggleType, onToggleRelation, onToggleNetwork, onClear, settings, onDensity, onMinWeight,
  } = props
  const active = selectedTypes.size + selectedRelations.size + selectedNetworks.size
  const types = nodeTypeChips(typeCounts)
  const relations = relationChips(relationCounts)
  return (
    <GraphPopover label="筛选" icon={FilterIcon} badge={active} width={288}>
      {types.length > 0 && (
        <div className="bc-graph-pop-section">
          <span className="bc-graph-pop-title">节点类型</span>
          <div className="bc-graph-pop-chips">
            {types.map((item) => (
              <button
                key={item.key}
                type="button"
                className="bc-graph-chip"
                data-active={selectedTypes.has(item.key) || undefined}
                aria-pressed={selectedTypes.has(item.key)}
                onClick={() => onToggleType(item.key)}
              >
                <span className="bc-graph-dot" style={{ background: item.color }} />
                {item.label}
                <span className="bc-graph-chip-count">{typeCounts[item.key] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {relations.length > 0 && (
        <div className="bc-graph-pop-section">
          <span className="bc-graph-pop-title">关系</span>
          <div className="bc-graph-pop-chips">
            {relations.map((item) => (
              <button
                key={item.key}
                type="button"
                className="bc-graph-chip"
                data-active={selectedRelations.has(item.key) || undefined}
                aria-pressed={selectedRelations.has(item.key)}
                onClick={() => onToggleRelation(item.key)}
              >
                <span className="bc-graph-dot" style={{ background: item.color }} />
                {item.label}
                <span className="bc-graph-chip-count">{relationCounts[item.key] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {networkCounts.length > 0 && (
        <div className="bc-graph-pop-section">
          <span className="bc-graph-pop-title">网络</span>
          <div className="bc-graph-pop-chips">
            {networkCounts.map((network) => (
              <button
                key={network.name}
                type="button"
                className="bc-graph-chip"
                data-active={selectedNetworks.has(network.name) || undefined}
                aria-pressed={selectedNetworks.has(network.name)}
                onClick={() => onToggleNetwork(network.name)}
              >
                {network.name}
                <span className="bc-graph-chip-count">{network.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="bc-graph-pop-section">
        <span className="bc-graph-pop-title">采样</span>
        <label className="bc-graph-field">
          <span>边数上限</span>
          <select
            className="bc-graph-select"
            value={settings.density}
            aria-label="采样边数"
            onChange={(event) => onDensity(Number(event.target.value))}
          >
            {DENSITY_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <GraphRange
          label="最小权重"
          value={settings.minWeight}
          min={MIN_WEIGHT_RANGE.min}
          max={MIN_WEIGHT_RANGE.max}
          step={MIN_WEIGHT_RANGE.step}
          onChange={onMinWeight}
        />
      </div>
      <div className="bc-graph-pop-footer">
        <button
          type="button"
          className="bc-graph-pop-action"
          disabled={active === 0}
          onClick={onClear}
        >
          清除筛选
        </button>
      </div>
    </GraphPopover>
  )
}
