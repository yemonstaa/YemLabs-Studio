import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { readdirSync, lstatSync, statSync, readFileSync, realpathSync, mkdirSync, rmdirSync } from 'node:fs'
import { basename, dirname, join, isAbsolute } from 'node:path'
import { projectBriefLimit, reasoningPolicies, taskTypes } from '../src/contracts.ts'
import type { Agent, BackupData, Project, ProjectBuildResult, ProjectSave, Skill, Finding, ProjectMemory, Snapshot, ImportResult, Routes } from '../src/contracts.ts'
import { projectFolderError } from '../src/project-folders.ts'
import { defaults, providers } from '../src/workflows.ts'

type Kind = 'agent' | 'project' | 'skill' | 'finding' | 'memory'
type RecordData = Agent | Project | Skill | Finding | ProjectMemory
const keyOf = (path: string) => process.platform === 'win32' ? path.toLowerCase() : path

function checked(value: unknown, label: string, max: number, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new Error(label + ' must contain ' + (required ? '1–' : 'at most ') + max + ' characters.')
  }
  return value
}

function canonical(path: string) {
  if (!isAbsolute(path)) throw new Error('Choose an absolute local path.')
  return realpathSync(path)
}

function readMarkdown(path: string) {
  const stat = statSync(path)
  if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('Expected a Markdown file smaller than 1 MB.')
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path))
}

export class StudioStore {
  private db: DatabaseSync
  readonly dataPath: string

  constructor(dataPath: string) {
    this.dataPath = dataPath
    this.db = new DatabaseSync(dataPath)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS records (
        kind TEXT NOT NULL, id TEXT NOT NULL, origin TEXT, body TEXT NOT NULL,
        PRIMARY KEY (kind, id), UNIQUE (kind, origin)
      );
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, body TEXT NOT NULL);
    `)
  }

  close() { this.db.close() }

  initialize(home: string) {
    if (this.db.prepare("SELECT 1 FROM settings WHERE key = 'initialized'").get()) return
    this.importDefaults(home)
    this.db.prepare("INSERT INTO settings VALUES ('initialized','true')").run()
  }

  private list<T>(kind: Kind): T[] {
    return this.db.prepare('SELECT body FROM records WHERE kind = ? ORDER BY rowid DESC')
      .all(kind).map((row) => JSON.parse(row.body as string) as T)
  }

  get<T extends RecordData>(kind: Kind, id: string): T {
    const row = this.db.prepare('SELECT body FROM records WHERE kind = ? AND id = ?').get(kind, id)
    if (!row) throw new Error('This item no longer exists.')
    return JSON.parse(row.body as string) as T
  }

  private put(kind: Kind, item: RecordData, origin: string | null = null) {
    this.db.prepare(`INSERT INTO records(kind,id,origin,body) VALUES(?,?,?,?)
      ON CONFLICT(kind,id) DO UPDATE SET origin=excluded.origin, body=excluded.body`)
      .run(kind, item.id, origin, JSON.stringify(item))
  }

  snapshot(): Omit<Snapshot, 'projectsRoot'> {
    const routes = this.db.prepare("SELECT body FROM settings WHERE key = 'routes'").get()
    return {
      agents: this.list<Agent>('agent').sort((a, b) => a.name.localeCompare(b.name)),
      projects: this.projects(), skills: this.list<Skill>('skill').sort((a, b) => a.name.localeCompare(b.name)),
      findings: this.list<Finding>('finding').sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
      memories: this.list<ProjectMemory>('memory').sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
      routes: routes ? { ...defaults, ...JSON.parse(routes.body as string) } : defaults, dataPath: this.dataPath
    }
  }

  backupData(): BackupData {
    const { agents, projects, skills, findings, memories, routes } = this.snapshot()
    return { agents, projects, skills, findings, memories, routes }
  }

  restoreBackup(data: BackupData) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const existing = new Map(this.projects().map(project => [project.id, project]))
      this.db.exec('DELETE FROM records')
      for (const agent of [...data.agents].reverse()) this.put('agent', agent, agent.source && keyOf(agent.source))
      for (const project of [...data.projects].reverse()) {
        const previous = existing.get(project.id)
        const sameFolder = previous && keyOf(previous.path) === keyOf(project.path)
        this.put('project', { ...project, managedRoot: sameFolder ? previous.managedRoot : undefined,
          restored: sameFolder ? previous.restored : true }, keyOf(project.path))
      }
      for (const skill of [...data.skills].reverse()) this.put('skill', skill, keyOf(skill.source))
      for (const finding of [...data.findings].reverse()) this.put('finding', finding)
      for (const memory of [...data.memories].reverse()) this.put('memory', memory)
      this.saveRoutes(data.routes)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  projects() { return this.list<Project>('project') }

  recordBuild(projectId: string, directory: string, result: ProjectBuildResult) {
    const project = this.projects().find(item => item.id === projectId)
    if (project && keyOf(project.path) === keyOf(directory)) {
      this.put('project', { ...project, lastBuild: result }, keyOf(project.path))
    }
  }

  private originExists(kind: Kind, path: string) {
    return !!this.db.prepare('SELECT id FROM records WHERE kind = ? AND origin = ?').get(kind, keyOf(path))
  }

  importAgent(path: string): boolean {
    const source = canonical(path)
    if (!['agents.md', 'agents.override.md'].includes(basename(source).toLowerCase())) {
      throw new Error('Select an AGENTS.md or AGENTS.override.md file.')
    }
    if (this.originExists('agent', source)) return false
    const name = basename(dirname(source))
    this.put('agent', {
      id: randomUUID(), name, role: ({ WebDev: 'Web development', SoftDev: 'Software engineering' } as Record<string, string>)[name] ?? 'Development',
      source, instructions: readMarkdown(source)
    }, keyOf(source))
    return true
  }

  importDefaults(home: string): ImportResult {
    const result: ImportResult = { added: 0, skipped: 0, issues: [] }
    const capture = (label: string, operation: () => boolean) => {
      try { result[operation() ? 'added' : 'skipped']++ }
      catch (error) { result.issues.push(label + ' — ' + (error as Error).message) }
    }
    for (const name of ['WebDev', 'SoftDev']) {
      capture(name, () => this.importAgent(join(home, 'YemLabs', name, 'AGENTS.md')))
    }
    try {
      const root = join(home, '.agents', 'skills')
      const seen = new Set<string>()
      const walk = (folder: string, depth: number) => {
        if (depth > 5) return
        const sourceFolder = canonical(folder)
        if (seen.has(keyOf(sourceFolder))) return
        seen.add(keyOf(sourceFolder))
        const entries = readdirSync(sourceFolder, { withFileTypes: true })
        const markdown = entries.find((entry) => entry.name.toLowerCase() === 'skill.md' && entry.isFile())
        if (markdown) {
          const path = join(sourceFolder, markdown.name)
          capture(basename(folder), () => {
            const source = canonical(path)
            if (this.originExists('skill', source)) return false
            const content = readMarkdown(source)
            const description = content.match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2') ?? ''
            this.put('skill', { id: randomUUID(), name: basename(folder), description, content, source }, keyOf(source))
            return true
          })
          return
        }
        for (const entry of entries) {
          if (entry.name.startsWith('.')) continue
          const child = join(sourceFolder, entry.name)
          if (!entry.isDirectory() && !(depth === 0 && lstatSync(child).isSymbolicLink())) continue
          try { if (statSync(child).isDirectory()) walk(child, depth + 1) }
          catch (error) { result.issues.push(entry.name + ' — ' + (error as Error).message) }
        }
      }
      walk(root, 0)
    } catch (error) { result.issues.push('Skills — ' + (error as Error).message) }
    return result
  }

  saveAgent(input: Parameters<import('../src/contracts.ts').Studio['saveAgent']>[0]) {
    const current = input.id ? this.get<Agent>('agent', input.id) : null
    const name = checked(input.name, 'Agent name', 120).trim()
    const role = checked(input.role, 'Role', 150).trim()
    const instructions = checked(input.instructions, 'Instructions', 1024 * 1024, false)
    const reasoning = input.reasoning ?? current?.reasoning ?? 'auto'
    if (!reasoningPolicies.includes(reasoning)) throw new Error('Choose a supported reasoning preference.')
    const source = current?.source ?? null
    this.put('agent', { id: current?.id ?? randomUUID(), name, role, instructions, source, reasoning }, source && keyOf(source))
  }

  saveProject(input: ProjectSave) {
    const current = input.id ? this.get<Project>('project', input.id) : null
    const name = checked(input.name, 'Project name', 120).trim()
    const brief = checked(input.brief ?? current?.brief ?? '', 'Project brief', projectBriefLimit, false).trim()
    if (input.agentId !== null) this.get<Agent>('agent', input.agentId)
    const location = checked(input.path, 'Folder', 4096).trim()
    let created: string | undefined
    try {
      if (input.createFolder) {
        if (current) throw new Error('Create a new project to make a new folder.')
        const invalid = projectFolderError(name)
        if (invalid) throw new Error(invalid)
        if (!isAbsolute(location) || (process.platform === 'win32' &&
            !/^(?:[a-z]:[\\/]|[\\/]{2}[^?.\\/][^\\/]*[\\/][^\\/]+)/i.test(location))) {
          throw new Error('Choose a full folder path, such as D:\\Yemlabs\\Projects.')
        }
        mkdirSync(location, { recursive: true })
        const folder = join(canonical(location), name)
        if (this.originExists('project', folder)) throw new Error('This folder is already registered.')
        try { mkdirSync(folder) } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
            throw new Error('That name is already in use here. Choose another project name or use an existing folder.')
          }
          throw error
        }
        created = folder
      }
      const path = canonical(created ?? location)
      if (!statSync(path).isDirectory()) throw new Error('Choose a project folder.')
      if (this.originExists('project', path) && keyOf(current?.path ?? '') !== keyOf(path)) {
        throw new Error('This folder is already registered.')
      }
      const managedRoot = created ? dirname(path) : current && keyOf(current.path) === keyOf(path) ? current.managedRoot : undefined
      const lastBuild = current && keyOf(current.path) === keyOf(path) ? current.lastBuild : undefined
      this.put('project', { id: current?.id ?? randomUUID(), name, path, agentId: input.agentId, managedRoot, brief, restored: current?.restored, lastBuild }, keyOf(path))
    } catch (error) {
      if (created) {
        try { rmdirSync(created) } catch { /* Keep the folder if files were added or it is in use. */ }
      }
      throw error
    }
  }

  saveFinding(input: Parameters<import('../src/contracts.ts').Studio['saveFinding']>[0]) {
    const current = input.id ? this.get<Finding>('finding', input.id) : null
    if (input.kind !== 'research' && input.kind !== 'review') throw new Error('Choose a valid finding type.')
    const project = input.projectId === null ? null : this.get<Project>('project', input.projectId)
    const title = checked(input.title, 'Title', 160).trim()
    const query = checked(input.query, 'Task', 16000).trim()
    const body = checked(input.body, 'Findings', 250000)
    const sources = checked(input.sources, 'Sources', 24000, false)
    const provider = checked(input.provider, 'Provider', 80).trim()
    const finding = { id: current?.id ?? randomUUID(), title, query, body, sources, provider,
      kind: input.kind, projectId: input.projectId, savedAt: new Date().toISOString() }
    const excerpt = checked(input.briefExcerpt ?? '', 'Brief excerpt', 1000, false).trim()
    if (!excerpt) {
      this.put('finding', finding)
      return
    }
    if (!project) throw new Error('Choose a project before adding findings to its brief.')
    const brief = [project.brief, 'Research · ' + title + '\n' + excerpt].filter(Boolean).join('\n\n')
    if (brief.length > projectBriefLimit) {
      throw new Error('The excerpt will not fit in the project brief. Shorten it or clear it to save the finding by itself.')
    }
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.put('finding', finding)
      this.put('project', { ...project, brief }, keyOf(project.path))
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  saveMemory(input: Parameters<import('../src/contracts.ts').Studio['saveMemory']>[0]) {
    const current = input.id ? this.get<ProjectMemory>('memory', input.id) : null
    if (input.projectId !== null) this.get<Project>('project', input.projectId)
    const title = checked(input.title, 'Memory title', 160).trim()
    const summary = checked(input.summary, 'Summary', 6000)
    const decisions = checked(input.decisions, 'Decisions', 4000, false)
    const changedFiles = checked(input.changedFiles, 'Changed files', 4000, false)
    const nextSteps = checked(input.nextSteps, 'Next steps', 4000, false)
    this.put('memory', { id: current?.id ?? randomUUID(), projectId: input.projectId, title, summary,
      decisions, changedFiles, nextSteps, savedAt: new Date().toISOString() })
  }

  projectMemories(projectId: string, maxItems = 3) {
    return this.list<ProjectMemory>('memory').filter((item) => item.projectId === projectId)
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(0, maxItems)
  }

  saveRoutes(routes: Routes) {
    const configured = Object.fromEntries(taskTypes.map((kind) => {
      const route = routes[kind]
      if (!Object.hasOwn(providers, route)) throw new Error('Choose a supported workflow.')
      return [kind, route]
    }))
    this.db.prepare(`INSERT INTO settings VALUES ('routes',?) ON CONFLICT(key) DO UPDATE SET body=excluded.body`)
      .run(JSON.stringify(configured))
  }

  remove(kind: 'agent' | 'project' | 'finding' | 'memory', id: string) {
    if (!['agent', 'project', 'finding', 'memory'].includes(kind)) throw new Error('Unsupported item.')
    this.get(kind, id)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      if (kind === 'agent') {
        for (const project of this.list<Project>('project').filter((item) => item.agentId === id)) {
          this.put('project', { ...project, agentId: null }, keyOf(project.path))
        }
      }
      if (kind === 'project') {
        for (const finding of this.list<Finding>('finding').filter((item) => item.projectId === id)) {
          this.put('finding', { ...finding, projectId: null })
        }
        for (const memory of this.list<ProjectMemory>('memory').filter((item) => item.projectId === id)) {
          this.put('memory', { ...memory, projectId: null })
        }
      }
      this.db.prepare('DELETE FROM records WHERE kind = ? AND id = ?').run(kind, id)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}
