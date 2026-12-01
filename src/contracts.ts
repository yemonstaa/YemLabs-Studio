import type { WorkbenchAPI } from './workbench-types.ts'
export type Agent = { id: string; name: string; role: string; instructions: string; source: string | null; reasoning?: ReasoningPolicy }
export const projectBriefLimit = 3000
export type ProjectBuildResult = { exitCode: number; finishedAt: string; mode: 'build' | 'debug' }
export type Project = { id: string; name: string; path: string; agentId: string | null; managedRoot?: string; brief?: string; restored?: boolean; lastBuild?: ProjectBuildResult }
export type ProjectSave = Pick<Project, 'name' | 'path' | 'agentId' | 'brief'> & { id?: string; createFolder?: boolean }
export type ProjectRemoval = { id: string; name: string; path: string; action: 'recycle' | 'unlink'; reason: string }
export type Skill = { id: string; name: string; description: string; content: string; source: string }
export type Finding = {
  id: string; title: string; query: string; body: string; sources: string; provider: string;
  kind: 'research' | 'review'; projectId: string | null; savedAt: string
}
export type ProjectMemory = {
  id: string; projectId: string | null; title: string; summary: string; decisions: string;
  changedFiles: string; nextSteps: string; savedAt: string
}
export const taskTypes = ['Research', 'Web development', 'Software development', 'Architecture', 'Independent review'] as const
export type TaskType = typeof taskTypes[number]
export type Workflow = 'codex' | 'gemini' | 'local'
export type Routes = Record<TaskType, Workflow>
export type Snapshot = { agents: Agent[]; projects: Project[]; skills: Skill[]; findings: Finding[]; memories: ProjectMemory[]; routes: Routes; dataPath: string; projectsRoot: string }
export type BackupData = Omit<Snapshot, 'dataPath' | 'projectsRoot'>
export type BackupPreview = { token: string; name: string; createdAt: string; counts: Record<Exclude<keyof BackupData, 'routes'>, number> }
export type ImportResult = { added: number; skipped: number; issues: string[] }
export type Usage = { plan: string; windows: { label: string; used: number; minutes: number | null; resets: number | null }[] }
export type ProviderLink = 'gemini' | 'codex-usage' | 'gemini-limits' | 'gemini-api-usage'
export type ShellKind = 'powershell' | 'cmd'
export const projectActions = ['build', 'clean', 'debug', 'test'] as const
export type ProjectAction = (typeof projectActions)[number]
export type ProjectBuildTool = 'Gradle' | 'Maven'
export type LaunchMode = 'project' | 'chat'
export type ReasoningEffort = 'low' | 'medium' | 'high'
export const reasoningPolicies = ['auto', 'low', 'medium', 'high', 'default'] as const
export type ReasoningPolicy = (typeof reasoningPolicies)[number]
export type CodexLaunch = { mode: LaunchMode; agentId: string | null; projectId: string | null; effort: ReasoningEffort | null; includeProjectMemory: boolean; includeResearch: boolean; useObscura: boolean; allowLocalSites: boolean; task: string }
export type TerminalSession = { id: string; title: string; directory: string; effort?: ReasoningEffort | null; projectId?: string | null; isCodex?: boolean; action?:boolean }
export type TerminalEvent = { id: string; data: string; lastCommandExitCode?:number } | { id: string; exitCode: number; projectBuild?: boolean }
export type Preferences = { pins: string[]; collapsed: boolean; recipes: { name: string; prompt: string }[] }
export interface Studio extends WorkbenchAPI {
  preferences(): Promise<Preferences>
  savePreferences(value: Preferences): Promise<void>
  snapshot(): Promise<Snapshot>
  createBackup(): Promise<string | null>
  previewBackup(): Promise<BackupPreview | null>
  restoreBackup(token: string): Promise<string>
  importDefaults(): Promise<ImportResult>
  importAgent(): Promise<ImportResult | null>
  pickFolder(): Promise<string | null>
  saveAgent(input: Pick<Agent, 'name' | 'role' | 'instructions' | 'reasoning'> & { id?: string }): Promise<void>
  saveProject(input: ProjectSave): Promise<void>
  saveFinding(input: Omit<Finding, 'id' | 'savedAt'> & { id?: string; briefExcerpt?: string }): Promise<void>
  saveMemory(input: Omit<ProjectMemory, 'id' | 'savedAt'> & { id?: string }): Promise<void>
  saveRoutes(routes: Routes): Promise<void>
  remove(kind: 'agent' | 'finding' | 'memory', id: string): Promise<void>
  previewProjectRemoval(id: string): Promise<ProjectRemoval>
  removeProject(id: string, action: ProjectRemoval['action'], path: string): Promise<void>
  open(link: ProviderLink): Promise<void>
  copy(value: string): Promise<void>
  launch(input: CodexLaunch): Promise<TerminalSession>
  startShell(kind: ShellKind, projectId: string | null): Promise<TerminalSession>
  getProjectBuildTool(projectId: string): Promise<ProjectBuildTool | null>
  runProjectAction(projectId: string, action: ProjectAction): Promise<TerminalSession>
  terminalAttach(id: string): Promise<void>
  terminalInput(id: string, data: string): Promise<void>
  terminalResize(id: string, columns: number, rows: number): Promise<void>
  terminalClose(id: string): Promise<void>
  terminalAck(id: string, count: number): Promise<void>
  terminalClipboard(): Promise<string>
  onTerminalEvent(listener: (event: TerminalEvent) => void): () => void
  usage(): Promise<Usage>
}
export const channels = {
  chooseContext: 'studio:chooseContext',
  workState:'studio:workState',
  workRun: 'studio:workRun',
  workCancel: 'studio:workCancel',
  workActivity: 'studio:workActivity',
  workApply: 'studio:workApply',
  checkpoints: 'studio:checkpoints',
  restoreCheckpoint: 'studio:restoreCheckpoint',
  terminalContext: 'studio:terminalContext',
  restartTerminal: 'studio:restartTerminal',
  preferences: 'studio:preferences', savePreferences: 'studio:save-preferences',
  snapshot: 'studio:snapshot', importDefaults: 'studio:import-defaults', importAgent: 'studio:import-agent',
  createBackup: 'studio:create-backup', previewBackup: 'studio:preview-backup', restoreBackup: 'studio:restore-backup',
  pickFolder: 'studio:pick-folder', saveAgent: 'studio:save-agent', saveProject: 'studio:save-project',
  saveFinding: 'studio:save-finding', saveMemory: 'studio:save-memory', saveRoutes: 'studio:save-routes', remove: 'studio:remove',
  previewProjectRemoval: 'studio:preview-project-removal', removeProject: 'studio:remove-project',
  open: 'studio:open', copy: 'studio:copy', launch: 'studio:launch', usage: 'studio:usage',
  startShell: 'studio:start-shell', terminalAttach: 'studio:terminal-attach', terminalInput: 'studio:terminal-input',
  getProjectBuildTool: 'studio:project-build-tool', runProjectAction: 'studio:project-action',
  terminalResize: 'studio:terminal-resize', terminalClose: 'studio:terminal-close', terminalAck: 'studio:terminal-ack',
  terminalClipboard: 'studio:terminal-clipboard', onTerminalEvent: 'studio:terminal-event'
} as const
