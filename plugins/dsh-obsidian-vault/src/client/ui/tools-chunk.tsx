/**
 * Lazy package-local chunk entry for optional workspace tools. It keeps the
 * print dialog and the plugin inventory out of the main client bundle; the
 * main bundle loads this chunk only when one of those surfaces opens.
 * @module dsh-obsidian-vault/client/ui/tools-chunk
 */
export { PrintDialog } from './PrintDialog.tsx'
export { PluginPanel } from './plugins/PluginPanel.tsx'
