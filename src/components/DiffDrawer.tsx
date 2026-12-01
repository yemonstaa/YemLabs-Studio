import { GitPullRequest } from 'lucide-react'
import { useState } from 'react'
import type { Hunk } from '../workbench-types'
export function DiffDrawer({
  hunks,
  apply,
  busy,
}: {
  hunks: Hunk[]
  apply: (ids: number[]) => void
  busy: boolean
}) {
  const [rejected, setRejected] = useState<number[]>([])
  const files = [...new Set(hunks.map((h) => h.path))]
  const picked = hunks.filter((h) => !rejected.includes(h.id)).map((h) => h.id)
  function toggle(ids: number[], accept: boolean) {
    setRejected((prev) => (accept ? prev.filter((i) => !ids.includes(i)) : [...new Set([...prev, ...ids])]))
  }
  return (
    <section className="diff-work">
      <header>
        <GitPullRequest size={17} />
        <h2>Review proposed changes</h2>
      </header>
      {!files.length ? (
        <p className="subtle">Changes waiting for approval will appear here after an Act run.</p>
      ) : (
        <>
          {files.map((path) => {
            const group = hunks.filter((h) => h.path === path)
            return (
              <article key={path}>
                <div className="diff-file">
                  <strong>{path}</strong>
                  <button
                    onClick={() =>
                      toggle(
                        group.map((h) => h.id),
                        true,
                      )
                    }
                  >
                    Accept file
                  </button>
                  <button
                    onClick={() =>
                      toggle(
                        group.map((h) => h.id),
                        false,
                      )
                    }
                  >
                    Reject file
                  </button>
                </div>
                {group.map((h) => (
                  <div className={'hunk ' + (rejected.includes(h.id) ? 'excluded' : '')} key={h.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!rejected.includes(h.id)}
                        onChange={(e) => toggle([h.id], e.target.checked)}
                      />{' '}
                      Accept hunk at line {h.line}
                    </label>
                    <pre>
                      {h.unified.map((line, index) => (
                        <span
                          key={index}
                          className={index === 0 ? 'diff-location' : line.startsWith('+') ? 'added' : 'removed'}
                        >
                          {line}
                          {'\n'}
                        </span>
                      ))}
                    </pre>
                  </div>
                ))}
              </article>
            )
          })}
          <footer>
            <button disabled={busy} onClick={() => apply([])}>
              Discard all
            </button>
            <button className="primary" disabled={!picked.length || busy} onClick={() => apply(picked)}>
              Apply {picked.length} selected
            </button>
          </footer>
        </>
      )}
    </section>
  )
}
