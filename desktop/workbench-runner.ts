import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createInterface } from 'node:readline'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { findCodex, codexEnvironment } from './codex.ts'
import { atomicWrite } from './preferences.ts'
import type { WorkRequest } from '../src/workbench-types.ts'
import { estimateEffort } from '../src/effort.ts'

const property = { type: 'string' }
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['message', 'changes'],
  properties: {
    message: property,
    changes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'before', 'after'],
        properties: { path: property, before: property, after: property },
      },
    },
  },
}
export type Reply = { message: string; changes: unknown[]; inputTokens?: number; outputTokens?: number }
export async function runCodex(
  storage: string,
  request: WorkRequest,
  prompt: string,
  signal: AbortSignal,
  activity: (title: string, detail: string) => void,
): Promise<Reply> {
  const cwd = join(storage, 'workbench-runner')
  mkdirSync(cwd, { recursive: true })
  const schemaPath = join(cwd, 'proposal.schema.json')
  atomicWrite(schemaPath, JSON.stringify(schema))
  const exe = findCodex(),
    env = codexEnvironment()
  const login = ['-c', 'forced_login_method="chatgpt"', '-c', 'model_provider="openai"']
  const auth = await promisify(execFile)(exe, [...login, 'login', 'status'], {
    cwd,
    env,
    signal,
    timeout: 15000,
    windowsHide: true,
  })
  if (!/Logged in using ChatGPT/i.test(auth.stdout + auth.stderr))
    throw new Error('Sign in to Codex with ChatGPT before starting a run.')
  const args = [
    ...login,
    '--no-daemon',
    '--ask-for-approval',
    'never',
    'exec',
    '--ignore-user-config',
    '--ignore-rules',
    '--ephemeral',
    '--skip-git-repo-check',
    '--sandbox',
    'read-only',
    '--json',
    '--output-schema',
    schemaPath,
    '-c',
    'web_search="disabled"',
    '-c',
    'model_reasoning_effort=' + JSON.stringify(estimateEffort(request.prompt, 'project').effort),
    ...[
      'shell_tool',
      'unified_exec',
      'apps',
      'plugins',
      'browser_use',
      'multi_agent',
      'multi_agent_v2',
      'hooks',
      'code_mode',
    ].flatMap((f) => ['--disable', f]),
    ...(request.model ? ['-c', 'model=' + JSON.stringify(request.model)] : []),
    '-',
  ]
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { cwd, env, windowsHide: true, signal, stdio: ['pipe', 'pipe', 'pipe'] })
    const lines = createInterface({ input: child.stdout })
    let final = '',
      stderr = '',
      failure = '',
      inputTokens: number | undefined,
      outputTokens: number | undefined
    const timer = setTimeout(() => {
      failure = 'Codex timed out.'
      child.kill()
    }, 300000)
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-2000)
    })
    lines.on('line', (line) => {
      try {
        const e = JSON.parse(line)
        if (e.type === 'item.completed' && e.item?.type === 'agent_message')
          final = String(e.item.text).slice(0, 500000)
        else if (e.item?.type && (e.type === 'item.started' || e.type === 'item.completed'))
          activity(e.item.type.replaceAll('_', ' '), String(e.item.command ?? e.item.text ?? e.type).slice(-2000))
        if (e.type === 'turn.completed') {
          inputTokens = e.usage?.input_tokens
          outputTokens = e.usage?.output_tokens
        }
        if (e.type === 'turn.failed') failure = String(e.error?.message || 'Codex run failed.')
      } catch {
        /* CLI diagnostics are not model events. */
      }
    })
    child.once('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.stdin.on('error', () => {})
    child.once('close', (code) => {
      clearTimeout(timer)
      if (code !== 0 || failure) {
        reject(new Error(failure || stderr || 'Codex stopped before completing the run.'))
        return
      }
      try {
        const parsed = JSON.parse(final)
        if (typeof parsed.message !== 'string' || !Array.isArray(parsed.changes)) throw Error()
        resolve({ ...parsed, inputTokens, outputTokens })
      } catch {
        reject(new Error('Codex returned an incomplete change proposal.'))
      }
    })
    child.stdin.end(prompt)
  })
}
