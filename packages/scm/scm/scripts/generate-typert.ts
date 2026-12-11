/**
 * Generate this package's Typert artifacts (`lib/typert.host.*` and
 * `lib/typert.remote-client.*`). The scm pair ships as the standalone
 * dsh-version-control plugin and stays out of the repository's face
 * aggregates, so the repo-wide `scripts/generate-typert.ts` pass cannot see
 * it; this script replays the same pipeline over a temporary aggregate that
 * adds this package's Host project to the real reference set.
 *
 * Usage: `tsx packages/scm/scm/scripts/generate-typert.ts` from anywhere.
 * Exit status 0 means the artifacts were written; 1 means generation failed.
 */

import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { writePackageArtifacts } from '../../../typert/generator/src/artifact-files.ts'
import { WorkspaceAnalyzer } from '../../../typert/generator/src/analyzer.ts'
import { FaceModelEmitter } from '../../../typert/generator/src/emitter.ts'
import { findWorkspaceRoot } from '../../../typert/generator/src/workspace.ts'

const PACKAGE = '@deepseek-ai/dsh-scm'
const TEMP_AGGREGATE = 'tsconfig.scm-gen.json'

const root = findWorkspaceRoot(join(import.meta.dirname, '..'))

// The aggregate drives registration discovery only; the analyzed program is
// each referenced project's own face config. Keep the real Host reference set
// so face-wide declaration merges match a full workspace pass, and add this
// package's Host project to it.
const parsed = ts.readConfigFile(join(root, 'tsconfig.host.json'), ts.sys.readFile)
if (parsed.error !== undefined) throw new Error(ts.flattenDiagnosticMessageText(parsed.error.messageText, '\n'))
const aggregate = {
  ...parsed.config as Record<string, unknown>,
  files: [],
  references: [
    ...(parsed.config as { references?: readonly unknown[] }).references ?? [],
    { path: './packages/scm/scm/tsconfig.host.json' },
  ],
}
writeFileSync(join(root, TEMP_AGGREGATE), `${JSON.stringify(aggregate, null, 2)}\n`)

try {
  const model = new WorkspaceAnalyzer({
    root,
    hostConfig: TEMP_AGGREGATE,
    // No client face here; an absent aggregate is skipped by the analyzer.
    clientConfig: 'tsconfig.scm-gen.absent.json',
    faces: ['host'],
    packages: [PACKAGE],
    checkDiagnostics: false,
    rejectBuildOutputs: true,
  }).analyze()
  let written = false
  for (const face of model.faces) {
    const emitter = new FaceModelEmitter(face)
    for (const packageModel of face.packages) {
      if (packageModel.name !== PACKAGE) continue
      writePackageArtifacts(join(root, packageModel.root), [{ ...emitter.emit(packageModel.name), packageRoot: packageModel.root }])
      written = true
    }
  }
  if (!written) throw new Error(`${PACKAGE} produced no Host Typert surface`)
  console.log('generate-typert(scm): wrote lib/typert.host.* and lib/typert.remote-client.*')
} finally {
  rmSync(join(root, TEMP_AGGREGATE), { force: true })
}
