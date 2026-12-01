import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Workbench } from '../dist/desktop/workbench.js'

// Opt-in. This uses one short turn of the signed-in user's ChatGPT allowance.
const root = mkdtempSync(resolve('codex-live-'))
const project = { id: 'fixture', name: 'Workbench smoke test', path: join(root, 'project'), agentId: null }
mkdirSync(project.path)
const file = join(project.path, 'sample.txt')
writeFileSync(file, 'colour: blue\n')
try {
  const bench = new Workbench(join(root, 'private'))
  const result = await bench.run(
    project,
    {
      projectId: project.id,
      mode: 'act',
      autonomy: 'ask',
      files: ['sample.txt'],
      prompt: 'In sample.txt replace exactly the word blue with green. Propose this one edit and use no tools.',
      git: false,
      terminal: '',
    },
    '',
  )
  assert.equal(readFileSync(file, 'utf8'), 'colour: blue\n')
  assert.equal(result.hunks.length, 1)
  const id = bench.apply(project, result.proposalId, [0])
  assert.equal(readFileSync(file, 'utf8'), 'colour: green\n')
  bench.history(project).restore(id)
  assert.equal(readFileSync(file, 'utf8'), 'colour: blue\n')
  console.log('Signed-in Codex proposed a real edit. Review, apply, and checkpoint restore succeeded.')
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}
