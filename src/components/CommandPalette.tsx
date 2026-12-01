import { Command, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
export type StudioCommand = { label: string; group: string; run: () => void }
export function CommandPalette({ commands, close }: { commands: StudioCommand[]; close: () => void }) {
  const [query, setQuery] = useState(''),
    [index, setIndex] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLDivElement>(null)
  const filtered = commands.filter((c) => (c.group + ' ' + c.label).toLowerCase().includes(query.toLowerCase()))
  useEffect(() => {
    const d = dialog.current
    d?.showModal()
    return () => d?.close()
  }, [])
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])
  const invoke = (c?: StudioCommand) => {
    if (c) {
      close()
      c.run()
    }
  }
  return (
    <dialog
      ref={dialog}
      className="cmd-palette"
      aria-label="Command palette"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="cmd-input">
        <Search size={18} />
        <input
          autoFocus
          placeholder="Find a command…"
          aria-label="Find a command"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex((i) => Math.max(0, Math.min(filtered.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))))
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              invoke(filtered[index])
            }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <div ref={list} className="cmd-list">
        {filtered.map((c, i) => (
          <button
            key={c.group + c.label}
            className={i === index ? 'highlight' : ''}
            onClick={() => invoke(c)}
            onMouseMove={() => setIndex(i)}
          >
            <Command size={14} />
            <span>{c.label}</span>
            <small>{c.group}</small>
          </button>
        ))}
        {!filtered.length && <p>No matching commands.</p>}
      </div>
    </dialog>
  )
}
