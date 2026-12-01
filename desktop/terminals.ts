import { ShellOutput, powerShellPrompt } from './shell-output.ts'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import type { IPty } from 'node-pty'
import type { ShellKind, TerminalEvent, TerminalSession } from '../src/contracts.ts'
import { within } from './project-removal.ts'

export type TerminalCommand = {
  executable: string; args: string | string[]; directory: string; title: string; env: NodeJS.ProcessEnv; projectAction?: boolean; checkpoint?:()=>()=>void;
}

type Session = {
  finishCheckpoint?:()=>void; command: TerminalCommand; onExit?: (code:number)=>void; output:ShellOutput; pty: IPty; buffer: string; attached: boolean; paused: boolean; unacknowledged: number;
  exitCode: number | null; directory: string; projectAction?: boolean; projectBuild?: boolean; timer?: ReturnType<typeof setTimeout>;
}

const watermark = 128 * 1024

export function shellCommand(kind: ShellKind, directory: string): TerminalCommand {
  const system = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')
  const env = process.env
  if (kind === 'powershell') {
    const modern = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe')
    const executable = statSync(modern, { throwIfNoEntry: false })?.isFile()
      ? modern : join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    return { executable, args: ['-NoLogo','-NoExit','-Command',powerShellPrompt], directory, title: 'PowerShell', env }
  }
  if (kind === 'cmd') return {
    executable: join(system, 'cmd.exe'), args: ['/D'], directory, title: 'Command Prompt', env
  }
  throw new Error('Choose a supported shell.')
}

export class Terminals {
  private sessions = new Map<string, Session>()

  constructor(private send: (event: TerminalEvent) => void) {}

  hasSessions() { return this.sessions.size > 0 }

  start(command: TerminalCommand, onExit?: (exitCode: number) => void): TerminalSession {
    if (this.sessions.size >= 6) throw new Error('Close a terminal tab before opening another.')
    if (command.projectAction && [...this.sessions.values()].some(session => session.projectAction && session.exitCode === null &&
        within(session.directory, command.directory) && within(command.directory, session.directory))) {
      throw new Error('A project action is already running in this folder.')
    }
    if (!statSync(command.directory, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error('The selected starting folder is unavailable.')
    }

    const id = randomUUID()
    const finishCheckpoint=command.checkpoint?.()
    let pty: IPty
    try {
      const { spawn } = require('node-pty') as typeof import('node-pty')
      pty = spawn(command.executable, command.args, {
        cwd: command.directory, env: { ...command.env, TERM: 'xterm-256color' },
        name: 'xterm-256color', cols: 100, rows: 30, useConptyDll: true
      })
    } catch {
      finishCheckpoint?.()
      throw new Error('Windows could not start ' + command.title + ' inside Studio.')
    }

    const session: Session = { finishCheckpoint, command, onExit, output:new ShellOutput(), pty, buffer: '', attached: false, paused: false, unacknowledged: 0,
      exitCode: null, directory: command.directory, projectAction: command.projectAction, projectBuild: !!onExit }
    this.sessions.set(id, session)
    pty.onData((data) => {
      if (this.sessions.get(id) !== session) return
      session.output.add(data)
      session.buffer += data
      if (!session.paused && session.buffer.length + session.unacknowledged >= watermark) {
        session.paused = true
        pty.pause()
      }
      if (session.attached && !session.timer) {
        session.timer = setTimeout(() => this.flush(id, session), 12)
      }
    })
    pty.onExit(({ exitCode }) => {
      if (this.sessions.get(id) !== session) return
      session.exitCode = exitCode
      this.finishCheckpoint(session)
      onExit?.(exitCode)
      if (session.attached) {
        this.flush(id, session)
        this.send({ id, exitCode, projectBuild: session.projectBuild })
      }
    })
    return { id, title: command.title, directory: command.directory }
  }

  private flush(id: string, session: Session) {
    clearTimeout(session.timer)
    session.timer = undefined
    const data = session.buffer
    session.buffer = ''
    if (!data) return
    session.unacknowledged += data.length
    this.send({ id, data, lastCommandExitCode: session.output.lastCode })
  }

  attach(id: string) {
    const session = this.sessions.get(id)
    if (!session || session.attached) return
    session.attached = true
    this.flush(id, session)
    if (session.exitCode !== null) this.send({ id, exitCode: session.exitCode, projectBuild: session.projectBuild })
  }

  acknowledge(id: string, count: number) {
    const session = this.sessions.get(id)
    if (!session || !Number.isSafeInteger(count) || count <= 0 || count > session.unacknowledged) return
    session.unacknowledged -= count
    if (session.paused && session.exitCode === null && session.unacknowledged + session.buffer.length < watermark / 4) {
      session.paused = false
      session.pty.resume()
    }
  }

  input(id: string, data: string) {
    if (typeof data !== 'string' || data.length > 1_000_000) throw new Error('Terminal input is too large.')
    const session = this.sessions.get(id)
    if (session?.exitCode === null) session.pty.write(data)
  }

  resize(id: string, cols: number, rows: number) {
    if (![cols, rows].every((size) => Number.isSafeInteger(size) && size > 0 && size <= 500)) return
    const session = this.sessions.get(id)
    if (session?.exitCode === null) session.pty.resize(cols, rows)
  }

  private finishCheckpoint(session:Session) {
    const finish=session.finishCheckpoint
    session.finishCheckpoint=undefined
    try{finish?.()}catch(error){console.error('Could not finalize source checkpoint',error)}
  }
  context(id: string) {
    const session=this.sessions.get(id)
    if(!session) throw new Error('Terminal session closed.')
    return {directory:session.directory,text:session.output.context(session.exitCode),exitCode:session.exitCode,lastCommandExitCode:session.output.lastCode}
  }
  restart(id:string) {
    const session=this.sessions.get(id)
    if(!session) throw new Error('Terminal session closed.')
    this.close(id)
    return this.start(session.command,session.onExit)
  }
  close(id: string) {
    const session = this.sessions.get(id)
    if (!session) return
    if (session.exitCode === null) {
      // Include MCP browser workers spawned below this Studio-owned console.
      if (process.platform === 'win32') {
        try { execFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
          ['/PID', String(session.pty.pid), '/T', '/F'], { windowsHide: true, timeout: 3000, stdio: 'ignore' }) } catch { /* ConPTY also releases its console below. */ }
      }
      session.pty.kill()
    }
    this.finishCheckpoint(session)
    this.sessions.delete(id)
    clearTimeout(session.timer)
  }

  async shutdown() {
    for (const session of this.sessions.values()) {
      if (session.exitCode === null) {
        try { session.pty.write('\x03') } catch { /* Already exiting. */ }
      }
    }
    await new Promise(resolve => setTimeout(resolve, 300))
    this.closeAll()
  }

  closeAll() {
    for (const id of this.sessions.keys()) {
      try { this.close(id) } catch { /* Continue releasing the other sessions on shutdown. */ }
    }
  }

  usesDirectory(directory: string) {
    return [...this.sessions.values()].some((session) =>
      session.exitCode === null && within(directory, session.directory))
  }
}
