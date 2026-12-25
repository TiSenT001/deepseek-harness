/** Host loader entry declaring the browser layout preferences. */
import z from '@deepseek-ai/schemastery'
import type { LayoutConfig } from './types.ts'

export type { LayoutConfig } from './types.ts'

/** Startup layout preferences synced to the browser. */
export type Config = LayoutConfig

/** Deployment-level layout preferences specified in cordis.yml. */
export const Config: z<{ sidebarStartCollapsed?: boolean }, Config> = z.object({
  sidebarStartCollapsed: z.boolean().default(false).volatile(),
})

/** Register the browser plugin without Host behavior. */
export function apply(): void {}
