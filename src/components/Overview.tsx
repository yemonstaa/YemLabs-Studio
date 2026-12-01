import {
  ArrowDownToLine,
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChevronRight,
  Code2,
  Folder,
  Sparkles,
  Terminal,
} from 'lucide-react'
import type { Snapshot } from '../contracts'

import { Empty, Go, Heading, Import, Launch } from './shared'
export function Overview({
  data,
  go,
  launch,
  chat,
  importItems,
}: {
  data: Snapshot
  go: Go
  launch: Launch
  chat: () => void
  importItems: Import
}) {
  const stats = [
    { name: 'Agents', count: data.agents.length, icon: Terminal, page: 'Agents' },
    { name: 'Projects', count: data.projects.length, icon: Folder, page: 'Projects' },
    { name: 'Imported skills', count: data.skills.length, icon: Boxes, page: 'Skills' },
    { name: 'Saved findings', count: data.findings.length, icon: BookOpen, page: 'Research library' },
  ] as const
  return (
    <>
      <Heading
        title="Command center"
        action={
          <button onClick={() => void importItems('defaults')}>
            <ArrowDownToLine size={16} /> Import workspace
          </button>
        }
      >
        Manage your agents, local projects, and research.
      </Heading>
      <section className="hero">
        <div className="hero-art" aria-hidden="true">
          <img className="hero-banner" src="./brand/yemlabs-banner.svg" alt="" />
        </div>
        <div className="hero-inner">
          <div className="hero-kicker">
            <Terminal size={16} /> CODEX WORKSPACE
          </div>
          <h2>
            Start a development
            <br />
            session.
          </h2>
          <p>Choose an agent and project, then run Codex inside Studio with the agent’s saved instructions.</p>
          <div className="hero-actions">
            <button className="primary hero-button" onClick={() => go('Workbench')}>
              Open workbench <ArrowUpRight size={18} />
            </button>
            <button className="hero-chat" onClick={() => launch()}>
              Launch Codex
            </button>
            <button className="hero-chat" onClick={chat}>
              Quick chat
            </button>
          </div>
        </div>
      </section>
      <section className="stats" aria-label="Workspace totals">
        {stats.map(({ name, count, icon: Icon, page }) => (
          <button key={name} className="stat" onClick={() => go(page)}>
            <div className="stat-top">
              <Icon size={19} />
              <ArrowUpRight size={15} />
            </div>
            <strong>{String(count).padStart(2, '0')}</strong>
            <span>{name}</span>
          </button>
        ))}
      </section>
      <div className="overview-columns">
        <section className="panel overview-panel">
          <div className="section-heading">
            <h2>Development agents</h2>
            <button className="text-button" onClick={() => go('Agents')}>
              Manage <ArrowRight size={15} />
            </button>
          </div>
          {data.agents.length ? (
            data.agents.slice(0, 3).map((agent) => (
              <div className="agent-row" key={agent.id}>
                <span className="row-mark">
                  {agent.name.toLowerCase().includes('web') ? <Code2 size={19} /> : <Terminal size={18} />}
                </span>
                <button className="row-main" onClick={() => go('Agents', agent.id)}>
                  <strong>{agent.name}</strong>
                  <small>{agent.role}</small>
                </button>
                <button
                  className="icon-only agent-arrow"
                  aria-label={'Launch ' + agent.name}
                  onClick={() => launch(agent.id)}
                >
                  <ArrowUpRight size={18} />
                </button>
              </div>
            ))
          ) : (
            <Empty>Import an AGENTS.md file or create your first agent.</Empty>
          )}
        </section>
        <section className="panel overview-panel">
          <div className="section-heading">
            <h2>Research workflows</h2>
            <button className="text-button" onClick={() => go('Task router')}>
              Open router <ArrowRight size={15} />
            </button>
          </div>
          <div className="agent-row">
            <span className="row-mark">
              <Sparkles size={18} />
            </span>
            <button className="row-main" onClick={() => go('Research library', 'new')}>
              <strong>Gemini research handoff</strong>
              <small>Copy a brief and save the findings locally</small>
            </button>
            <ChevronRight size={16} />
          </div>
          <div className="agent-row">
            <span className="row-mark">
              <ArrowDownUp size={18} />
            </span>
            <button className="row-main" onClick={() => go('Task router')}>
              <strong>Independent review</strong>
              <small>Send implementation context to a second provider</small>
            </button>
            <ChevronRight size={16} />
          </div>
        </section>
      </div>
    </>
  )
}
