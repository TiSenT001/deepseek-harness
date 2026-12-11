/** Locale lookup shared by the panel's extracted modules. */

import type { ScmPanelKey } from './locales.ts'

/** Locale lookup of the panel, as the slot injects it. */
export type Translate = (key: ScmPanelKey, params?: Readonly<Record<string, string | number>>) => string
