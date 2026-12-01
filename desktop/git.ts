import { existsSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import { execFileSync } from 'node:child_process'

function executable() {
  if (process.platform !== 'win32') return 'git'
  const dirs = [
    join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'cmd'),
    ...(process.env.PATH ?? '').split(delimiter).map((s) => s.replace(/^"|"$/g, '')),
  ]
  for (const dir of dirs) if (isAbsolute(dir) && existsSync(join(dir, 'git.exe'))) return join(dir, 'git.exe')
  throw new Error('Install Git for Windows to use file checkpoints and Git context.')
}
export function runGit(args: string[], options: { input?: string; cwd?: string; maxBuffer?: number } = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')),
  )
  const none = process.platform === 'win32' ? 'NUL' : '/dev/null'
  return execFileSync(
    executable(),
    [
      '--no-pager',
      '--no-optional-locks',
      '-c',
      'core.longpaths=true',
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.hooksPath=' + none,
      ...args,
    ],
    {
      ...options,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 12000,
      env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: none, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  )
}
