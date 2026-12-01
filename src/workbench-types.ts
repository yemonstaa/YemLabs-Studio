export type WorkMode = 'plan' | 'act'
export type Autonomy = 'ask' | 'edit' | 'auto'
export type WorkRequest = {
  projectId: string
  mode: WorkMode
  autonomy: Autonomy
  prompt: string
  files: string[]
  git: boolean
  terminal: string
  model?: string
}
export type Hunk = { id: number; path: string; line: number; before: string; after: string; unified: string[] }
export type Activity = { time: number; title: string; detail: string }
export type WorkResult = {
  message: string
  hunks: Hunk[]
  proposalId: string
  inputTokens?: number
  outputTokens?: number
  sessionTokens?: number
  checkpoint?: string
}
export type Checkpoint = { id: string; title: string; date: string }
export type TerminalContext = {
  directory: string
  text: string
  exitCode: number | null
  lastCommandExitCode?: number
}
export interface WorkbenchAPI {
  chooseContext(projectId: string): Promise<string[]>
  workState(projectId: string): Promise<{ busy: boolean; result?: WorkResult }>
  workRun(request: WorkRequest): Promise<WorkResult>
  workCancel(projectId: string): Promise<void>
  workActivity(projectId: string): Promise<Activity[]>
  workApply(projectId: string, proposalId: string, hunks: number[]): Promise<string | null>
  checkpoints(projectId: string): Promise<Checkpoint[]>
  restoreCheckpoint(projectId: string, id: string): Promise<void>
  terminalContext(id: string): Promise<TerminalContext>
  restartTerminal(id: string): Promise<import('./contracts').TerminalSession>
}
