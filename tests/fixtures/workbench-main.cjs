// Exercise the shipping main process and preload with a deterministic model reply.
const backend = require('../../dist/desktop/workbench-runner.js')
backend.runCodex = async (_storage, request, prompt) => {
  if (!prompt.includes('AGENTS.md') || !prompt.includes('Respect player data'))
    throw new Error('Missing project rules.')
  return {
    message: request.mode === 'plan' ? 'Plan the configuration update.' : 'Review the two configuration changes.',
    inputTokens: 48,
    outputTokens: 16,
    changes: [
      { path: 'plugin.yml', before: 'enabled: false', after: 'enabled: true' },
      { path: 'plugin.yml', before: 'limit: 2', after: 'limit: 4' },
      { path: 'notes.md', before: '', after: 'Documented.\n' },
    ],
  }
}
require('../../dist/desktop/main.js')
