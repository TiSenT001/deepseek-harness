import type { JSX } from 'react'
/**
 * Main-bundle lazy boundary for the Live Preview document editor. The editor
 * and CodeMirror live in `client.editor.js`, fetched through the module
 * loader's `require.async`; this wrapper is the only import the host page needs.
 * @module dsh-obsidian-vault/client/ui/editor/live/lazy
 */
import { lazy, Suspense, type ComponentType } from 'react'
import type { DocumentEditorProps } from './DocumentEditor.tsx'

interface DocumentChunkModule {
  readonly DocumentEditor: ComponentType<DocumentEditorProps>
}

interface AsyncRequire {
  readonly async?: (specifier: string) => Promise<unknown>
}

interface RequireHost {
  readonly __OV_REQUIRE__?: AsyncRequire
}

let pending: Promise<DocumentChunkModule> | undefined

/** Load the package-local document editor chunk once. */
function loadDocumentChunk(): Promise<DocumentChunkModule> {
  if (pending !== undefined) return pending
  const asynchronous = (globalThis as typeof globalThis & RequireHost).__OV_REQUIRE__?.async
  if (asynchronous === undefined) return Promise.reject(new Error('Document editor chunk loader is unavailable'))
  pending = asynchronous('./client.editor.js').then((module) => module as DocumentChunkModule)
  return pending
}

const LazyDocumentEditor = lazy(async () => {
  const module = await loadDocumentChunk()
  return { default: module.DocumentEditor }
})

/**
 * Render the Live Preview document editor, loading its chunk on first use.
 * @param props - the document editor props.
 */
export function DocumentEditorLazy(props: DocumentEditorProps): JSX.Element {
  return (
    <Suspense fallback={null}>
      <LazyDocumentEditor {...props} />
    </Suspense>
  )
}
