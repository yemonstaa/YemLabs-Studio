import { ChevronLeft, Folder, PanelLeftClose, PanelLeftOpen, Pin, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import type { Preferences, Project } from '../contracts'
export function ProjectRail({
  projects,
  selected,
  select,
  prefs,
  save,
  status,
  home,
  manage,
}: {
  projects: Project[]
  selected: string
  select: (id: string) => void
  prefs: Preferences
  save: (p: Preferences) => void
  status: (id: string) => string
  home: () => void
  manage: () => void
}) {
  const [filter, setFilter] = useState('')
  const sorted = projects
    .filter((p) => p.name.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => Number(prefs.pins.includes(b.id)) - Number(prefs.pins.includes(a.id)))
  return (
    <aside className={'project-rail ' + (prefs.collapsed ? 'compact' : '')}>
      <button className="wordmark" onClick={home} title="Command center">
        <img src="./brand/yemlabs-icon.svg" alt="" />
        {!prefs.collapsed && 'YemLabs'}
      </button>
      <div className="rail-caption">
        {!prefs.collapsed && <strong>Projects</strong>}
        <button
          className="icon-only"
          aria-label="Toggle project rail"
          onClick={() => save({ ...prefs, collapsed: !prefs.collapsed })}
        >
          {prefs.collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>
      {!prefs.collapsed && (
        <label className="rail-search">
          <Search size={14} />
          <input
            aria-label="Filter projects"
            placeholder="Filter projects"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
      )}
      <div className="rail-list">
        {sorted.map((p) => (
          <div className={'project-row ' + (p.id === selected ? 'current' : '')} key={p.id}>
            <button
              onClick={() => select(p.id)}
              title={p.name + ' · ' + status(p.id)}
              aria-label={'Switch to ' + p.name}
              aria-pressed={p.id === selected}
            >
              <Folder size={17} />
              {!prefs.collapsed && <span>{p.name}</span>}
              <i className={'signal ' + status(p.id)} aria-label={status(p.id)} />
            </button>
            {!prefs.collapsed && (
              <button
                className="pin"
                aria-label={'Pin ' + p.name}
                aria-pressed={prefs.pins.includes(p.id)}
                onClick={() =>
                  save({
                    ...prefs,
                    pins: prefs.pins.includes(p.id)
                      ? prefs.pins.filter((id) => id !== p.id)
                      : [...prefs.pins, p.id],
                  })
                }
              >
                <Pin size={12} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button className="rail-action" onClick={manage} title="Manage projects">
        <Plus size={15} />
        {!prefs.collapsed && 'Manage projects'}
      </button>
      <button className="rail-home" onClick={home} title="Back to Studio">
        <ChevronLeft size={16} />
        {!prefs.collapsed && 'Back to Studio'}
      </button>
    </aside>
  )
}
