import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

if (!process.argv[2]) throw new Error('Pass the path to the packaged Windows executable.')
const testData = mkdtempSync(resolve('portable-test-'))
let app
try {
  app = await electron.launch({ executablePath: resolve(process.argv[2]), args: ['--user-data-dir=' + testData] })
  const window = await app.firstWindow()
  await window.getByRole('heading', { name: 'Command center' }).waitFor()
  const result = await window.evaluate(() => globalThis.studio.snapshot())
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true)
  assert.equal(result.dataPath, resolve(testData, 'studio.sqlite'))
  assert.equal(await window.evaluate(() => typeof window.require), 'undefined')
  console.log('Packaged executable opened with SQLite and the isolated preload bridge.')
} finally {
  await app?.close().catch(() => {})
  rmSync(testData, { recursive: true, force: true })
}

