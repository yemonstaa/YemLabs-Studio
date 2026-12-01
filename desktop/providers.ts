import { shell } from 'electron'
import type { Agent, CodexLaunch, ProviderLink, Usage, Workflow } from '../src/contracts.ts'
import { allowsCost, providers } from '../src/workflows.ts'
import { codexUsage, prepareCodex } from './codex.ts'
import type { TerminalCommand } from './terminals.ts'

type Adapter = {
  open?: (destination: ProviderLink) => Promise<void>
  launch?: (agent: Agent | null, folder: string, storage: string,
    options: Pick<CodexLaunch, 'mode' | 'effort' | 'useObscura' | 'allowLocalSites'> &
      { projectMemory?: string; researchContext?: string; obscuraExecutable?: string }) => Promise<TerminalCommand>
  usage?: (storage: string) => Promise<Usage>
}

const links: Record<ProviderLink, string> = {
  gemini: 'https://gemini.google.com/app',
  'codex-usage': 'https://chatgpt.com/codex/settings/usage',
  'gemini-limits': 'https://support.google.com/gemini/answer/16275805',
  'gemini-api-usage': 'https://aistudio.google.com/usage'
}

function open(destination: ProviderLink) {
  return shell.openExternal(links[destination])
}

const adapters: Record<Exclude<Workflow, 'local'>, Adapter> = {
  codex: { open, launch: prepareCodex, usage: codexUsage },
  gemini: { open }
}

export function providerAction<K extends keyof Adapter>(id: keyof typeof adapters, action: K): NonNullable<Adapter[K]> {
  if (!allowsCost(providers[id].cost)) throw new Error('This provider is blocked by zero additional cost mode.')
  const capability = adapters[id][action]
  if (!capability) throw new Error('This provider does not support that action.')
  return capability
}

export function openProviderLink(destination: ProviderLink) {
  if (!Object.hasOwn(links, destination)) throw new Error('Unknown destination.')
  return providerAction(destination === 'codex-usage' ? 'codex' : 'gemini', 'open')(destination)
}
