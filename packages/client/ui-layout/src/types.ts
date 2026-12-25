/** Startup layout configuration shared by the Host and Client faces; types only. */
import type { Volatile } from '@deepseek-ai/cordis'

/** Live layout preferences synced to the browser. */
export interface LayoutConfig {
  /** Whether each newly loaded page starts with the sidebar collapsed. */
  sidebarStartCollapsed: Volatile<boolean>
}
