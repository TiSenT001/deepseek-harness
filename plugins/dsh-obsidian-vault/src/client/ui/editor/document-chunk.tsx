/**
 * Lazy chunk entry for the Live Preview document editor. The main bundle loads
 * this module with `require.async('./client.editor.js')`, so CodeMirror never
 * enters `client.js`; the chunk exports `DocumentEditor`.
 * @module dsh-obsidian-vault/client/ui/editor/document-chunk
 */
export { DocumentEditor } from './live/DocumentEditor.tsx'
export type { DocumentEditorMenuScene, DocumentEditorProps } from './live/DocumentEditor.tsx'
