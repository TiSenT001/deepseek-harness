import type { JSX } from 'react'
/** 体检问题清单：孤儿表、待核实空表（源码引用）、膨胀表（列结构）。 */
import { useState } from 'react'
import { loadTableInfo, loadTableUsage } from '../../api.ts'
import { reasonOf } from '../errors.ts'
import type { CheckupReport, TableInfo, TableUsage } from '../types.ts'

/** 一个可展开的膨胀表行：点开列结构。 */
function BloatRow({ name, count, info, open, busy, onToggle }: {
  name: string
  count: string | number
  info: TableInfo | undefined
  open: boolean
  busy: boolean
  onToggle: () => void
}): JSX.Element {
  return (
    <div className="bc-checkup-bloat">
      <button type="button" className="bc-checkup-row bc-checkup-row-btn" aria-expanded={open} onClick={onToggle}>
        <span className="bc-cron-name">{name}</span>
        <span>{typeof count === 'number' ? count.toLocaleString('zh-CN') : String(count)} 行</span>
      </button>
      {open && (
        <div className="bc-checkup-columns">
          {busy && <span className="bc-index-note">读取列结构…</span>}
          {!busy && info?.ok === false && <span className="bc-backup-error">{info.error ?? '读取失败'}</span>}
          {!busy && info?.ok === true && (
            <>
              <span className="bc-index-note">共 {info.columns?.length ?? 0} 列 · {info.rows?.toLocaleString('zh-CN')} 行</span>
              <div className="bc-checkup-tags">
                {(info.columns ?? []).map((column) => (
                  <span key={column.name} className="bc-checkup-tag" title={`${column.type || 'ANY'}${column.notnull ? ' NOT NULL' : ''}${column.pk ? ' PRIMARY KEY' : ''}`}>
                    {column.name}
                    <span className="bc-checkup-tag-type">{column.type || '—'}{column.pk ? ' · pk' : ''}</span>
                  </span>
                ))}
              </div>
              {((info.indexes ?? []).length > 0 || (info.triggers ?? []).length > 0) && (
                <div className="bc-checkup-index">
                  <span className="bc-index-note">
                    索引 {info.indexes?.length ?? 0} 个
                    {(info.triggers ?? []).length > 0 ? ` · 触发器 ${info.triggers?.length}` : ''}
                  </span>
                  {(info.indexes ?? []).length === 0 && (
                    <span className="bc-checkup-tag" data-tone="warn">无索引，可考虑补</span>
                  )}
                  <div className="bc-checkup-tags">
                    {(info.indexes ?? []).map((index) => (
                      <span key={index.name} className="bc-checkup-tag">
                        {index.name}{index.unique ? ' · unique' : ''}
                        <span className="bc-checkup-tag-type">{index.columns.join(', ')}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export interface CheckupTablesProps {
  report: CheckupReport
}

/**
 * 渲染问题清单。
 * @param props - 体检报告
 * @returns 问题清单元素
 */
export function CheckupTables({ report }: CheckupTablesProps): JSX.Element {
  const [tables, setTables] = useState<Record<string, TableInfo>>({})
  const [openTable, setOpenTable] = useState<string | null>(null)
  const [tableBusy, setTableBusy] = useState<string | null>(null)
  const [usage, setUsage] = useState<Record<string, TableUsage>>({})
  const [openUsage, setOpenUsage] = useState<string | null>(null)
  const [usageBusy, setUsageBusy] = useState<string | null>(null)

  const orphans = report.orphan_tables
  const empty = report.empty_unknown
  const bloated = report.bloated_tables

  const toggleTable = async (name: string): Promise<void> => {
    if (openTable === name) {
      setOpenTable(null)
      return
    }
    setOpenTable(name)
    if (tables[name] !== undefined) return
    setTableBusy(name)
    try {
      const info = await loadTableInfo(name)
      setTables((prev) => ({ ...prev, [name]: info }))
    } catch (e) {
      setTables((prev) => ({ ...prev, [name]: { ok: false, error: reasonOf(e) } }))
    } finally {
      setTableBusy(null)
    }
  }

  const toggleUsage = async (name: string): Promise<void> => {
    if (openUsage === name) {
      setOpenUsage(null)
      return
    }
    setOpenUsage(name)
    if (usage[name] !== undefined) return
    setUsageBusy(name)
    try {
      const info = await loadTableUsage(name)
      setUsage((prev) => ({ ...prev, [name]: info }))
    } catch (e) {
      setUsage((prev) => ({ ...prev, [name]: { ok: false, error: reasonOf(e) } }))
    } finally {
      setUsageBusy(null)
    }
  }

  return (
    <>
      {orphans.length > 0 && (
        <section className="bc-checkup-section">
          <h4>孤儿表（空 + 无写路径，可 DROP）</h4>
          <div className="bc-checkup-tags">
            {orphans.map((table) => <span key={table} className="bc-checkup-tag" data-tone="bad">{table}</span>)}
          </div>
        </section>
      )}

      {empty.length > 0 && (
        <section className="bc-checkup-section">
          <h4>待核实空表（空 + 有写路径，点击看源码引用）</h4>
          <div className="bc-checkup-tags">
            {empty.map((table) => (
              <button
                key={table}
                type="button"
                className="bc-checkup-tag bc-checkup-tag-btn"
                data-tone="warn"
                aria-expanded={openUsage === table}
                onClick={() => void toggleUsage(table)}
              >
                {table}
              </button>
            ))}
          </div>
          {openUsage !== null && empty.includes(openUsage) && (
            <div className="bc-checkup-usage">
              {usageBusy === openUsage && <span className="bc-index-note">扫描源码引用…</span>}
              {usageBusy !== openUsage && usage[openUsage]?.ok === false && (
                <span className="bc-backup-error">{usage[openUsage]?.error ?? '扫描失败'}</span>
              )}
              {usageBusy !== openUsage && usage[openUsage]?.ok === true && (
                <>
                  <span className="bc-index-note">
                    {openUsage} · 扫描 {usage[openUsage]?.scanned} 个文件 · {(usage[openUsage]?.matches ?? []).length} 处引用
                  </span>
                  {(usage[openUsage]?.matches ?? []).length === 0 && (
                    <span className="bc-index-note">没有找到引用</span>
                  )}
                  {(usage[openUsage]?.matches ?? []).map((match) => (
                    <div className="bc-checkup-usage-row" key={`${match.file}:${match.line}`}>
                      <span className="bc-checkup-use-file">{match.file}:{match.line}</span>
                      <code>{match.text}</code>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </section>
      )}

      {bloated.length > 0 && (
        <section className="bc-checkup-section">
          <h4>膨胀表（行数超过 10 万，点开看列结构）</h4>
          <div className="bc-checkup-list">
            {bloated.map(([table, count]) => (
              <BloatRow
                key={String(table)}
                name={String(table)}
                count={count ?? '—'}
                info={tables[String(table)]}
                open={openTable === String(table)}
                busy={tableBusy === String(table)}
                onToggle={() => void toggleTable(String(table))}
              />
            ))}
          </div>
        </section>
      )}

      <div className="bc-index-sample">
        已知事件驱动空表 {report.known_event_driven} 个（列在 system_checkup.py 的白名单里，属正常）
      </div>
    </>
  )
}
