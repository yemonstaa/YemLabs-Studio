import { projectRules } from './workspace-files.ts'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { readdirSync, statSync } from 'node:fs'
import { join, delimiter, isAbsolute } from 'node:path'
import { createInterface } from 'node:readline'
import type { Agent, CodexLaunch, Usage } from '../src/contracts.ts'
import type { TerminalCommand } from './terminals.ts'

const exec = promisify(execFile)
const noPaid = ['-c', 'forced_login_method="chatgpt"', '-c', 'model_provider="openai"']
const releaseRule = 'YemLabs policy: Never push commits, publish releases, or deploy without explicit owner approval.'

export function codexEnvironment() {
  const blocked = /^(OPENAI_(API_KEY|BASE_URL|API_BASE|ORGANIZATION|PROJECT)|AZURE_OPENAI_.*|CODEX_(API_KEY|OPENAI_API_KEY|BASE_URL|OVERRIDE_HOME|AUTH_TOKEN))$/i
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !blocked.test(name)))
}

export function findCodex() {
  if (process.platform !== 'win32') throw new Error('The Codex launcher requires Windows.')
  const bundled = process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'node_modules', '@openai', 'codex') : ''
  const platform = process.arch === 'arm64' ? 'arm64' : 'x64'
  const roots = [bundled, ...((process.env.PATH ?? '').split(delimiter).map((dir) =>
    dir && isAbsolute(dir) ? join(dir, 'node_modules', '@openai', 'codex') : ''))]
  const candidates = (process.env.PATH ?? '').split(delimiter)
    .map((dir) => dir.replace(/^"|"$/g, '')).filter(isAbsolute).map((dir) => join(dir, 'codex.exe'))
  for (const root of new Set(roots.filter(Boolean))) {
    for (const vendor of [join(root, 'vendor'), join(root, 'node_modules', '@openai', 'codex-win32-' + platform, 'vendor')]) {
      try {
        for (const entry of readdirSync(vendor)) candidates.unshift(join(vendor, entry, 'bin', 'codex.exe'))
      } catch { /* This layout is not installed. */ }
    }
  }
  const codex = candidates.find((path) => {
    try { return statSync(path).isFile() } catch { return false }
  })
  if (!codex) throw new Error('Install the official Codex CLI for Windows and add it to your PATH.')
  return codex
}

export function launchArguments(agent: Agent | null, directory: string,
  options?: Pick<CodexLaunch, 'mode' | 'effort' | 'useObscura' | 'allowLocalSites'> &
    { projectMemory?: string; researchContext?: string; obscuraExecutable?: string }) {
  const chat = options?.mode === 'chat'
  const instructions = [releaseRule, agent ? 'Selected studio agent: ' + agent.name + ' — ' + agent.role : '',
    agent?.instructions ?? '', options?.projectMemory ?? '', options?.researchContext ?? ''].filter(Boolean).join('\n\n')
  const toml = JSON.stringify(instructions).replace(/\u007f/g, '\\u007F')
  const effort = options?.effort
  if (effort && !['low', 'medium', 'high'].includes(effort)) throw new Error('Choose a supported reasoning level.')
  const args = [...noPaid, '--no-daemon', '--cd', directory, '--sandbox', chat ? 'read-only' : 'workspace-write',
    '--ask-for-approval', chat ? 'never' : 'on-request', '-c', 'developer_instructions=' + toml,
    ...(effort ? ['-c', 'model_reasoning_effort=' + JSON.stringify(effort)] : [])]
  if (options?.useObscura) {
    if (!options.obscuraExecutable || !isAbsolute(options.obscuraExecutable)) throw new Error('Obscura is unavailable.')
    const server = 'mcp_servers.yemlabs_obscura'
    const obscuraArgs = ['mcp', ...(options.allowLocalSites ? ['--allow-private-network'] : [])]
    args.push('-c', server + '.command=' + JSON.stringify(options.obscuraExecutable),
      '-c', server + '.args=' + JSON.stringify(obscuraArgs),
      '-c', server + '.enabled=true', '-c', server + '.default_tools_approval_mode="prompt"',
      '-c', server + '.disabled_tools=["web_search"]', '-c', server + '.startup_timeout_sec=15',
      '-c', server + '.tool_timeout_sec=90', '-c', server + '.env.OBSCURA_WEB_SEARCH=""')
  } else if (options?.allowLocalSites) throw new Error('Enable the Obscura browser before allowing local preview sites.')
  return args
}

export function quoteWindows(value: string) {
  return '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, '$&$&') + '"'
}

export async function prepareCodex(agent: Agent | null, directory: string, dataDirectory: string,
  options: Pick<CodexLaunch, 'mode' | 'effort' | 'useObscura' | 'allowLocalSites'> &
    { projectMemory?: string; researchContext?: string; obscuraExecutable?: string }): Promise<TerminalCommand> {
  if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) throw new Error('The project folder is unavailable.')
  if (options.useObscura && (!options.obscuraExecutable ||
      !statSync(options.obscuraExecutable, { throwIfNoEntry: false })?.isFile())) {
    throw new Error('Obscura is unavailable. See the README to install it, or turn off Obscura for this session.')
  }
  const codex = findCodex()
  const env = codexEnvironment()
  let status
  try { status = await exec(codex, [...noPaid, 'login', 'status'], { cwd: dataDirectory, env, timeout: 12000, windowsHide: true }) }
  catch { throw new Error('Codex could not verify a ChatGPT sign-in. Run codex login in Studio’s Terminal and retry.') }
  if (!/Logged in using ChatGPT/i.test(status.stdout + status.stderr)) {
    throw new Error('Zero additional cost mode requires an existing ChatGPT sign-in.')
  }
  const rules = options.mode === 'project' ? projectRules(directory) : ''
  const args = launchArguments(agent, directory, { ...options, projectMemory: [options.projectMemory, rules].filter(Boolean).join('\n\n') }).map(quoteWindows).join(' ')
  if (args.length > 28000) throw new Error('These instructions exceed the Windows launch limit. Shorten them and try again.')
  return { executable: codex, args, directory, env,
    title: options.mode === 'chat' ? 'Codex chat' : agent ? 'Codex · ' + agent.name : 'Codex' }
}

type QuotaWindow = { usedPercent?: number; windowDurationMins?: number | null; resetsAt?: number | null }
type Bucket = { limitId?: string; limitName?: string | null; primary?: QuotaWindow | null; secondary?: QuotaWindow | null }
type QuotaResult = { rateLimits?: Bucket; rateLimitsByLimitId?: Record<string, Bucket> | null }

export function usageWindows(result: QuotaResult): Usage['windows'] {
  const grouped = Object.values(result.rateLimitsByLimitId ?? {})
  const buckets = grouped.length ? grouped : result.rateLimits ? [result.rateLimits] : []
  return buckets.flatMap((bucket) => (['primary', 'secondary'] as const).flatMap((key) => {
    const window = bucket[key]
    if (typeof window?.usedPercent !== 'number' || !Number.isFinite(window.usedPercent)) return []
    return [{ label: (bucket.limitName || bucket.limitId || 'Codex') + ' · ' + key, used: window.usedPercent,
      minutes: window.windowDurationMins ?? null, resets: window.resetsAt ?? null }]
  }))
}

export function codexUsage(cwd: string): Promise<Usage> {
  const executable = findCodex()
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [...noPaid, 'app-server', '--listen', 'stdio://'], {
      cwd, env: codexEnvironment(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']
    })
    const lines = createInterface({ input: child.stdout })
    let settled = false
    let plan = 'ChatGPT'
    const finish = (error: string | null, data?: Usage) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      lines.close()
      child.stdin.destroy()
      child.kill()
      if (error) reject(new Error(error))
      else resolve(data!)
    }
    const timer = setTimeout(() => finish('Codex usage timed out. Open the official dashboard or try again.'), 15000)
    const send = (method: string, id?: number, params?: object) =>
      child.stdin.write(JSON.stringify({ method, id, params }) + '\n')
    child.on('error', () => finish('Could not start Codex App Server.'))
    child.stdin.on('error', () => finish('Could not connect to Codex App Server.'))
    child.on('close', () => finish('Codex App Server closed before returning usage.'))
    lines.on('line', (line) => {
      if (settled) return
      try {
        const message = JSON.parse(line)
        if (![0, 1, 2].includes(message.id) || message.method) return
        if (message.error) {
          finish('Codex could not return official usage. Check your ChatGPT sign-in or open the provider dashboard.')
        } else if (message.id === 0) {
          send('initialized', undefined, {})
          send('account/read', 1, { refreshToken: false })
        } else if (message.id === 1) {
          const account = message.result?.account
          if (account?.type !== 'chatgpt') {
            finish('Sign in to Codex with ChatGPT to refresh usage.')
            return
          }
          plan = typeof account.planType === 'string' ? account.planType : plan
          send('account/rateLimits/read', 2)
        } else {
          finish(null, { plan, windows: usageWindows(message.result ?? {}) })
        }
      } catch { finish('Codex returned an unreadable usage response.') }
    })
    send('initialize', 0, { clientInfo: { name: 'yemlabs_agent_studio', title: 'YemLabs Agent Studio', version: '0.6.0' } })
  })
}
