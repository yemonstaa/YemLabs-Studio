import { runGit } from './git.ts'
import { captureSource } from './source-snapshot.ts'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, realpathSync, unlinkSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { atomicWrite } from './preferences.ts'
import { filePath, readText } from './workspace-files.ts'
import type { Checkpoint, Hunk } from '../src/workbench-types.ts'

export type FileEdit = { path: string; before: string | null; after: string | null }
export type Proposal = { hunks: Hunk[]; originals: Map<string, string | null> }
function unifiedLines(source: string, offset: number, before: string, after: string) {
  const start = source.lastIndexOf('\n', Math.max(0, offset - 1)) + 1
  const end = source.indexOf('\n', offset + before.length)
  const left = source.slice(start, offset),
    right = source.slice(offset + before.length, end < 0 ? undefined : end)
  const lines = (s: string) => (s ? s.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n') : [])
  const old = lines(left + before + right),
    next = lines(left + after + right)
  const line = source.slice(0, offset).split('\n').length
  return [
    '@@ -' +
      (old.length ? line : line - 1) +
      ',' +
      old.length +
      ' +' +
      (next.length ? line : line - 1) +
      ',' +
      next.length +
      ' @@',
    ...old.map((text) => '- ' + text),
    ...next.map((text) => '+ ' + text),
  ]
}
export function prepareProposal(
  directory: string,
  originals: Map<string, string | null>,
  input: unknown,
): Proposal {
  if (!Array.isArray(input) || input.length > 80) throw new Error('Invalid change set.')
  const hunks: Hunk[] = []
  const seen = new Map<string, string>()
  for (const change of input) {
    if (
      !change ||
      typeof change.path !== 'string' ||
      typeof change.before !== 'string' ||
      typeof change.after !== 'string' ||
      change.after.length > 100000 ||
      change.after.includes('\0')
    )
      throw new Error('Invalid text edit.')
    const path = change.path.replaceAll('\\', '/')
    filePath(directory, path)
    const key = path.toLowerCase()
    if (seen.has(key) && seen.get(key) !== path) throw new Error('Conflicting file names.')
    seen.set(key, path)
    if (!originals.has(path)) {
      if (readText(directory, path) !== null) throw new Error('Attach ' + path + ' before editing it.')
      originals.set(path, null)
    }
    const content = originals.get(path) ?? ''
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const before = change.before.replace(/\r?\n/g, eol)
    const after = change.after.replace(/\r?\n/g, eol)
    if (before === after) continue
    const i = content.indexOf(before)
    if ((!before && content) || i < 0 || (before && content.indexOf(before, i + 1) >= 0))
      throw new Error('Ambiguous or outdated change in ' + path + '. Request a more specific edit.')
    if (
      hunks.some(
        (h) =>
          h.path === path &&
          (!before ||
            (i < content.indexOf(h.before) + h.before.length && content.indexOf(h.before) < i + before.length)),
      )
    )
      throw new Error('Overlapping edits in ' + path)
    hunks.push({
      id: hunks.length,
      path,
      line: content.slice(0, i).split('\n').length,
      before,
      after,
      unified: unifiedLines(content, i, before, after),
    })
  }
  return { originals, hunks }
}
export function selectedEdits(proposal: Proposal, ids: number[]): FileEdit[] {
  if (
    !Array.isArray(ids) ||
    ids.some((id) => !Number.isInteger(id) || !proposal.hunks[id]) ||
    ids.length !== new Set(ids).size
  )
    throw new Error('Invalid hunk selection.')
  const selected = ids.map((id) => proposal.hunks[id])
  return [...new Set(selected.map((h) => h.path))].map((path) => {
    const before = proposal.originals.get(path) ?? null
    const source = before ?? ''
    let after = source
    for (const h of selected
      .filter((h) => h.path === path)
      .sort((a, b) => source.indexOf(b.before) - source.indexOf(a.before))) {
      const i = source.indexOf(h.before)
      after = after.slice(0, i) + h.after + after.slice(i + h.before.length)
    }
    if (Buffer.byteLength(after) > 256000) throw new Error('Result exceeds the text file limit.')
    return { path, before, after }
  })
}

export class Checkpoints {
  private repo: string
  private storage: string
  private directory: string
  constructor(storage: string, directory: string) {
    this.storage = storage
    this.directory = directory
    const identity = realpathSync(directory).toLowerCase()
    this.repo = join(storage, createHash('sha256').update(identity).digest('hex'))
  }
  private git(args: string[], input?: string) {
    return runGit(
      ['--git-dir', this.repo, '-c', 'user.name=YemLabs Studio', '-c', 'user.email=studio@localhost', ...args],
      { input, maxBuffer: 64 * 1024 * 1024 },
    )
  }
  list(): Checkpoint[] {
    if (!existsSync(join(this.repo, 'refs/heads/history')) && !existsSync(join(this.repo, 'packed-refs')))
      return []
    return this.git(['log', '-100', '--format=%H%x09%aI%x09%s', 'refs/heads/history'])
      .trim()
      .split('\n')
      .map((row) => {
        const [id, date, title] = row.split('\t')
        return { id, date, title }
      })
  }
  private write(edit: FileEdit) {
    if (readText(this.directory, edit.path) !== edit.before)
      throw new Error('File changed since preview: ' + edit.path)
    const path = filePath(this.directory, edit.path, true)
    if (edit.after === null) unlinkSync(path)
    else {
      mkdirSync(dirname(path), { recursive: true })
      filePath(this.directory, edit.path)
      atomicWrite(path, edit.after, statSync(path, { throwIfNoEntry: false })?.mode)
    }
  }
  private initialize() {
    mkdirSync(this.storage, { recursive: true })
    if (!existsSync(join(this.repo, 'HEAD')))
      this.git(['init', '-q', '--initial-branch=history', '--bare', this.repo])
  }
  beginSourceRun(title: string) {
    const before = captureSource(this.directory)
    this.initialize()
    const blob = this.git(['hash-object', '-w', '--stdin'], JSON.stringify(before)).trim()
    const ref = 'refs/yemlabs/in-progress/' + randomUUID()
    this.git(['update-ref', ref, blob])
    return () => {
      const after = captureSource(this.directory)
      const edits: FileEdit[] = []
      for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (before[path] !== after[path])
          edits.push({ path, before: before[path] ?? null, after: after[path] ?? null })
      }
      if (edits.length) this.record(edits, title)
      this.git(['update-ref', '-d', ref, blob])
    }
  }
  private record(edits: FileEdit[], title: string) {
    this.initialize()
    const parent = this.list()[0]?.id
    const blob = this.git(['hash-object', '-w', '--stdin'], JSON.stringify(edits)).trim()
    const tree = this.git(['mktree'], '100644 blob ' + blob + '\tchanges.json\n').trim()
    const id = this.git([
      'commit-tree',
      tree,
      ...(parent ? ['-p', parent] : []),
      '-m',
      title.replace(/\s+/g, ' ').slice(0, 120),
    ]).trim()
    this.git(['update-ref', 'refs/heads/history', id, parent ?? '0'.repeat(40)])
    return id
  }
  apply(edits: FileEdit[], title: string) {
    for (const edit of edits)
      if (readText(this.directory, edit.path) !== edit.before)
        throw new Error('File changed since preview: ' + edit.path)
    const id = this.record(edits, title)
    const completed: FileEdit[] = []
    try {
      for (const edit of edits) {
        this.write(edit)
        completed.push(edit)
      }
    } catch (error) {
      for (const e of completed.reverse()) this.write({ path: e.path, before: e.after, after: e.before })
      throw error
    }
    return id
  }
  restore(id: string) {
    if (!this.list().some((c) => c.id === id)) throw new Error('Unknown checkpoint.')
    const edits = JSON.parse(this.git(['show', id + ':changes.json'])) as FileEdit[]
    const inverse = edits.flatMap((e) => {
      const current = readText(this.directory, e.path)
      if (current === e.before) return []
      if (current !== e.after) throw new Error('Later changes in ' + e.path + ' prevent a safe restore.')
      return [{ path: e.path, before: e.after, after: e.before }]
    })
    if (inverse.length) this.apply(inverse, 'Undo checkpoint ' + id.slice(0, 8))
  }
}
