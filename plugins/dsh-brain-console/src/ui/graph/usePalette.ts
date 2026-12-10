/** 随宿主主题切换刷新调色板：主题类名或内联变量变化时重读令牌。 */
import { useEffect, useState } from 'react'
import { readPalette, type GraphPalette } from './render/palette.ts'

/**
 * 订阅主题变化。
 * @returns 当前调色板
 */
export function usePalette(): GraphPalette {
  const [palette, setPalette] = useState(readPalette)
  useEffect(() => {
    const refresh = (): void => setPalette(readPalette())
    const observer = new MutationObserver(refresh)
    const options: MutationObserverInit = {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'data-ds-dark-theme', 'style'],
    }
    observer.observe(document.documentElement, options)
    // 暗色主题标记在 body 上，两边都要观察。
    if (document.body !== null) observer.observe(document.body, options)
    return () => observer.disconnect()
  }, [])
  return palette
}
