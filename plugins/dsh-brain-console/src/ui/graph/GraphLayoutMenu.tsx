/** 图谱布局浮层：斥力、连线长度与向心，改完只加热仿真，不重建、不重新采样。 */
import { GraphPopover } from './GraphPopover.tsx'
import { GraphRange } from './GraphRange.tsx'
import { SlidersIcon } from './icons.tsx'
import { DEFAULT_FORCES, FORCE_RANGES, type GraphForces } from './layout/forces.ts'

export interface GraphLayoutMenuProps {
  forces: GraphForces
  onChange: (forces: GraphForces) => void
  onReset: () => void
  /** 是否按网络分团。 */
  cluster: boolean
  onCluster: (cluster: boolean) => void
}

/**
 * 渲染布局参数入口与面板。
 * @param props - 当前力参数与回调
 * @returns 布局浮层
 */
export function GraphLayoutMenu({ forces, onChange, onReset, cluster, onCluster }: GraphLayoutMenuProps): JSX.Element {
  const patch = (next: Partial<GraphForces>): void => onChange({ ...forces, ...next })
  return (
    <GraphPopover label="布局" icon={SlidersIcon} width={248}>
      <div className="bc-graph-pop-section">
        <span className="bc-graph-pop-title">力导向</span>
        <GraphRange
          label="斥力"
          value={forces.repel}
          min={FORCE_RANGES.repel.min}
          max={FORCE_RANGES.repel.max}
          step={FORCE_RANGES.repel.step}
          format={(value) => value.toFixed(1)}
          onChange={(value) => patch({ repel: value })}
        />
        <GraphRange
          label="连线力"
          value={forces.link}
          min={FORCE_RANGES.link.min}
          max={FORCE_RANGES.link.max}
          step={FORCE_RANGES.link.step}
          format={(value) => value.toFixed(2)}
          onChange={(value) => patch({ link: value })}
        />
        <GraphRange
          label="连线长度"
          value={forces.linkDistance}
          min={FORCE_RANGES.linkDistance.min}
          max={FORCE_RANGES.linkDistance.max}
          step={FORCE_RANGES.linkDistance.step}
          format={(value) => String(Math.round(value))}
          onChange={(value) => patch({ linkDistance: value })}
        />
        <GraphRange
          label="向心"
          value={forces.center}
          min={FORCE_RANGES.center.min}
          max={FORCE_RANGES.center.max}
          step={FORCE_RANGES.center.step}
          onChange={(value) => patch({ center: value })}
        />
      </div>
      <div className="bc-graph-pop-section">
        <span className="bc-graph-pop-title">分组</span>
        <button
          type="button"
          className="bc-graph-toggle"
          role="switch"
          aria-checked={cluster}
          data-on={cluster || undefined}
          onClick={() => onCluster(!cluster)}
        >
          <span className="bc-graph-toggle-knob" />
          按网络分团
        </button>
        <span className="bc-graph-pop-note">
          每个 network 一团，关闭后回到单球布局
        </span>
      </div>
      <div className="bc-graph-pop-section">
        <span className="bc-graph-pop-title">数据</span>
        <button
          type="button"
          className="bc-graph-toggle"
          role="switch"
          aria-checked={forces.dataDriven}
          data-on={forces.dataDriven || undefined}
          onClick={() => patch({ dataDriven: !forces.dataDriven })}
        >
          <span className="bc-graph-toggle-knob" />
          按权重/层级/关系调节边长与强度
        </button>
        <span className="bc-graph-pop-note">
          关闭后所有边使用统一长度与强度（纯度数驱动）
        </span>
      </div>
      <div className="bc-graph-pop-footer">
        <button type="button" className="bc-graph-pop-action" onClick={onReset}>
          恢复默认
        </button>
        <span className="bc-graph-pop-note">默认 斥力 {DEFAULT_FORCES.repel} · 连线力 {DEFAULT_FORCES.link} · 长度 {DEFAULT_FORCES.linkDistance}</span>
      </div>
    </GraphPopover>
  )
}
