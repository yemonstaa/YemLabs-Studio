import { FilePlus, GitBranch, Play, Terminal, X } from 'lucide-react'
import { estimateEffort } from '../effort'
import type { Autonomy, WorkMode, WorkResult } from '../workbench-types'
type Props = {
  text: string
  set: (s: string) => void
  mode: WorkMode
  autonomy: Autonomy
  policy: (s: Autonomy) => void
  files: string[]
  drop: (p: string) => void
  attach: () => void
  git: boolean
  toggleGit: () => void
  terminal: string
  toggleTerminal: () => void
  submit: () => void
  cancel: () => void
  busy: boolean
  blocked: boolean
  usage?: WorkResult
}
export function PromptComposer(p: Props) {
  return (
    <form
      className="prompt-box"
      onSubmit={(e) => {
        e.preventDefault()
        if (!p.blocked && !p.busy && p.text.trim()) p.submit()
      }}
    >
      <div className="attachments">
        {p.files.map((f) => (
          <button type="button" key={f} onClick={() => p.drop(f)} title={'Remove ' + f}>
            {f}
            <X size={12} />
          </button>
        ))}
      </div>
      <textarea
        aria-label="Task prompt"
        placeholder="Describe the task…"
        maxLength={12000}
        value={p.text}
        onChange={(e) => p.set(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.form?.requestSubmit()
          }
        }}
      />
      {p.terminal && (
        <details className="attached-output">
          <summary>Attached terminal output</summary>
          <pre>{p.terminal}</pre>
        </details>
      )}
      <div className="compose-controls">
        <div>
          <button type="button" onClick={p.attach} disabled={p.blocked || p.busy}>
            <FilePlus size={13} />
            @file
          </button>
          <button type="button" onClick={p.toggleTerminal} aria-pressed={!!p.terminal}>
            <Terminal size={13} />
            @terminal
          </button>
          <button type="button" aria-pressed={p.git} onClick={p.toggleGit}>
            <GitBranch size={13} />
            @git
          </button>
        </div>
        {p.busy ? (
          <button type="button" onClick={p.cancel}>
            Stop run
          </button>
        ) : (
          <button className="primary" disabled={p.blocked || !p.text.trim()}>
            <Play size={14} />
            {p.mode === 'plan' ? 'Run plan' : 'Run task'}
          </button>
        )}
      </div>
      <div className="composer-foot">
        {p.mode === 'act' ? (
          <select
            aria-label="Approval policy"
            value={p.autonomy}
            onChange={(e) => p.policy(e.target.value as Autonomy)}
          >
            <option value="ask">Ask Every Step</option>
            <option value="edit">Auto-Edit Files</option>
            <option value="auto">Autopilot</option>
          </select>
        ) : (
          <strong>Read-only</strong>
        )}
        <span>{estimateEffort(p.text, 'project').effort} effort</span>
        <span title="Estimate for typed text and terminal attachment">
          ~{Math.ceil((p.text.length + p.terminal.length) / 4)} draft tokens
        </span>
        {p.usage?.inputTokens !== undefined && (
          <span title={'Last run: ' + p.usage.inputTokens + ' input / ' + p.usage.outputTokens + ' output'}>
            {p.usage.sessionTokens?.toLocaleString()} session tokens
          </span>
        )}
        <span>$0 additional</span>
      </div>
    </form>
  )
}
