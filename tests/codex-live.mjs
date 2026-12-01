import { codexUsage } from '../dist/desktop/codex.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const root = mkdtempSync(resolve('codex-live-'))
try {
  const usage = await codexUsage(root)
  console.log('Official Codex App Server returned', usage.windows.length, 'quota windows.')
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 100 })
}

