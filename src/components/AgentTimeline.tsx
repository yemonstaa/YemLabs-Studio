import { BookOpen, Check, CircleAlert, FileText, ListTree, Terminal } from 'lucide-react'
import type { Activity } from '../workbench-types'
export function AgentTimeline({
  events,
  busy,
  brief,
  choose,
}: {
  events: Activity[]
  busy: boolean
  brief?: string
  choose: (text: string) => void
}) {
  return (
    <section className="timeline">
      <header>
        <ListTree size={16} />
        <h2>Session activity</h2>
        {busy && <span className="running">Running</span>}
      </header>
      {events.length === 0 ? (
        <div className="bench-start">
          <span className="start-symbol">
            <Terminal size={24} />
          </span>
          <h2>What are you working on?</h2>
          <p>{brief || 'Start with a plan or attach the file you want to change.'}</p>
          <div className="starting-points">
            <button onClick={() => choose('Plan the next change for this project.')}>
              <BookOpen size={14} />
              Plan next change
            </button>
            <button onClick={() => choose('Help me diagnose a failing test.')}>
              <Terminal size={14} />
              Diagnose a test
            </button>
          </div>
        </div>
      ) : (
        <ol>
          {events.map((e, i) => (
            <li key={i + '-' + e.time}>
              <span className="event-icon">
                {e.title.includes('stopped') ? (
                  <CircleAlert size={14} />
                ) : e.title.startsWith('Read') ? (
                  <FileText size={14} />
                ) : (
                  <Check size={14} />
                )}
              </span>
              <details open={/Plan ready|Codex reply/.test(e.title)}>
                <summary>
                  {e.title}
                  <time>{new Date(e.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                </summary>
                <pre>{e.detail || e.title}</pre>
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
