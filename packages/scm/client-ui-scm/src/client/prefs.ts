/** Browser-stored view preferences for the version-control panel. */

/**
 * Read one stored numeric preference.
 * @param key - storage key.
 * @param fallback - value used when nothing valid is stored.
 * @param max - exclusive upper bound.
 * @returns the stored value or the fallback.
 */
export function readNumber(key: string, fallback: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key)
    const value = raw === null ? Number.NaN : Number.parseInt(raw, 10)
    return Number.isInteger(value) && value >= 0 && value < max ? value : fallback
  } catch {
    return fallback
  }
}

/**
 * Read one stored boolean preference.
 * @param key - storage key.
 * @param fallback - value used when nothing is stored.
 * @returns the stored value or the fallback.
 */
export function readBool(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? fallback : raw !== 'false'
  } catch {
    return fallback
  }
}

/**
 * Read the stored branch scope.
 * @param key - storage key.
 * @returns the stored scope, defaulting to every branch.
 */
export function readScope(key: string): 'all' | 'local' | 'remote' {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === 'local' || raw === 'remote' ? raw : 'all'
  } catch {
    return 'all'
  }
}

/**
 * Read the stored graph orientation.
 * @param key - storage key.
 * @returns the stored orientation, defaulting to the horizontal branch explorer.
 */
export function readOrientation(key: string): 'horizontal' | 'vertical' {
  try {
    return window.localStorage.getItem(key) === 'vertical' ? 'vertical' : 'horizontal'
  } catch {
    return 'horizontal'
  }
}

/**
 * Store one view preference, ignoring a browser that refuses storage.
 * @param key - storage key.
 * @param value - value to store.
 */
export function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Private-mode storage refuses writes; the preference simply does not persist.
  }
}
