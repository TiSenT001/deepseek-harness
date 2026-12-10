import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { scanZstdFrames } from 'file:///G:/Software/deepseek-harness/packages/session/session-persistence-jsonl/src/zstd.ts'
const root = 'G:/Software/deepseek-harness/.dsh-home/sessions/--G-Software-deepseek-harness--'
for (const sess of readdirSync(root)) {
  const raw = readFileSync(join(root, sess, 'session.jsonl.zstd'))
  const { frames } = scanZstdFrames(raw)
  const hdr = JSON.parse(zstdDecompressSync(raw.subarray(frames[0].start, frames[0].end)).toString('utf8'))
  console.log(sess.slice(0, 24), '| cwd:', hdr.cwd, '| frames:', frames.length)
}
