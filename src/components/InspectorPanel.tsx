import { History, Layers, Terminal } from 'lucide-react'
import type { Project } from '../contracts'
import type { Checkpoint } from '../workbench-types'
export function InspectorPanel({
  model,
  project,
  agent,
  history,
  restore,
  terminal,
  busy,
}: {
  model: string
  project?: Project
  agent?: string
  history: Checkpoint[]
  restore: (id: string) => void
  terminal: () => void
  busy: boolean
}) {
  return (
    <aside className="bench-inspector">
      <header>
        <Layers size={16} />
        <h2>Inspector</h2>
      </header>
      <section>
        <h3>Project context</h3>
        <dl>
          <dt>Folder</dt>
          <dd title={project?.path} className="inspect-path">
            {project?.path || 'Choose a project'}
          </dd>
          <dt>Agent</dt>
          <dd>{agent || 'Codex default'}</dd>
          <dt>Provider</dt>
          <dd>{model || 'Codex default model'} · ChatGPT sign-in</dd>
        </dl>
      </section>
      <section>
        <h3>
          <History size={14} /> File checkpoints
        </h3>
        {history.length ? (
          history.map((c) => (
            <button
              key={c.id}
              disabled={busy}
              className="restore-row"
              onClick={() => restore(c.id)}
              title={'Restore ' + c.title}
            >
              <strong>{c.title}</strong>
              <small>{new Date(c.date).toLocaleString()} · Restore</small>
            </button>
          ))
        ) : (
          <p>Your first file edit creates a restore point.</p>
        )}
      </section>
      <button className="inspect-terminal" onClick={terminal}>
        <Terminal size={15} />
        Toggle terminal
      </button>
    </aside>
  )
}
