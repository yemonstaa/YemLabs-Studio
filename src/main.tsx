import { Check, ChevronRight, CircleAlert, Search, ShieldCheck, SquareTerminal, X } from 'lucide-react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Workbench } from './components/Workbench'
import type { ImportResult, LaunchMode, Studio, TerminalSession } from './contracts'
import './styles.css'
import { TerminalWorkspace } from './terminal'
import './workbench.css'

declare global {
  interface Window {
    studio: Studio
  }
}

import { LaunchDialog } from './components/LaunchDialog'
import { Overview } from './components/Overview'
import { ModelHub, Research, Router } from './components/ResearchPages'
import { BackupPage, ProviderPage } from './components/SettingsPages'
import { api, Empty, nav, Page } from './components/shared'
import { Agents, MemoryPage, Projects, Skills } from './components/WorkspacePages'
import { useStudioState } from './hooks/useStudioState'
function App() {
  const [benchProject, setBenchProject] = useState('')
  useEffect(() => {
    const set = (e: Event) => setBenchProject((e as CustomEvent<string>).detail)
    window.addEventListener('studio-project', set)
    return () => window.removeEventListener('studio-project', set)
  }, [])
  const [dock, setDock] = useState(false)
  const {
    data,
    loaded,
    page,
    setPage,
    selected,
    setSelected,
    notice,
    setNotice,
    pending,
    launching,
    setLaunching,
    draftReview,
    setDraftReview,
    guard,
    setGuard,
    launchSeed,
    setLaunchSeed,
    terminals,
    setTerminals,
    terminalId,
    setTerminalId,
    read,
    run,
  } = useStudioState()
  const go = (next: Page, id: string | null = null) => {
    if (guard && !guard()) return
    setPage(next)
    setSelected(id)
    setGuard(null)
    if (next !== 'Research library') setDraftReview(null)
  }
  const select = (id: string | null) => {
    if (id === selected || (id !== null && guard && !guard())) return
    setSelected(id)
    if (page === 'Research library') setDraftReview(null)
  }
  const openLaunch = (
    agent?: string,
    project?: string,
    mode?: LaunchMode,
    task?: string,
    copyTaskOnLaunch = false,
    includeProjectMemory = true,
    resume = false,
  ) => {
    if (pending || (guard && !guard())) return
    setLaunchSeed({ agent, project, mode, task, copyTaskOnLaunch, includeProjectMemory, resume })
    setLaunching(true)
  }
  const addTerminal = (session: TerminalSession) => {
    setTerminals((previous) => [...previous, session])
    setTerminalId(session.id)
    if (page === 'Workbench') setDock(true)
    else setPage('Terminal')
    setSelected(null)
    setGuard(null)
    setDraftReview(null)
  }
  const importItems = async (mode: 'defaults' | 'file') => {
    await run(async () => {
      const result: ImportResult | null = await (mode === 'defaults' ? api.importDefaults() : api.importAgent())
      if (!result) return
      await read()
      setNotice({
        text:
          result.added +
          ' imported · ' +
          result.skipped +
          ' already in Studio' +
          (result.issues.length ? ' · ' + result.issues.join(' · ') : ''),
        error: !!result.issues.length,
      })
    })
  }
  const copy = (text: string) => run(() => api.copy(text), 'Copied to clipboard.')
  return (
    <div className={'app ' + (page === 'Workbench' ? 'workbench-open' : '')}>
      <aside className="sidebar">
        <button className="brand" onClick={() => go('Overview')} aria-label="YemLabs Agent Studio home">
          <img className="brand-wordmark" src="./brand/yemlabs-logo.svg" alt="YemLabs Agent Studio" />
        </button>
        <div className="sidebar-rule" />
        <div className="nav-group">
          <div className="nav-label">Workspace</div>
          <button onClick={() => go('Workbench')}>
            <SquareTerminal size={18} />
            Workbench
          </button>
          {nav.slice(0, 6).map(({ label, icon: Icon }) => (
            <button
              key={label}
              onClick={() => go(label)}
              aria-current={page === label ? 'page' : undefined}
              className={page === label ? 'active' : ''}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
        <div className="nav-group">
          <div className="nav-label">Orchestration</div>
          {nav.slice(6, 8).map(({ label, icon: Icon }) => (
            <button
              key={label}
              onClick={() => go(label)}
              aria-current={page === label ? 'page' : undefined}
              className={page === label ? 'active' : ''}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
          {nav.slice(9, 11).map(({ label, icon: Icon }) => (
            <button
              key={label}
              onClick={() => go(label)}
              aria-current={page === label ? 'page' : undefined}
              className={page === label ? 'active' : ''}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
        <div className="nav-group">
          <div className="nav-label">Memory</div>
          {nav.slice(8, 9).map(({ label, icon: Icon }) => (
            <button
              key={label}
              onClick={() => go(label)}
              aria-current={page === label ? 'page' : undefined}
              className={page === label ? 'active' : ''}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <span className="status-dot" />
          <div>
            <strong>Local workspace</strong>
            <small>SQLite on this device</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{page}</strong>
          </div>
          <button
            className="command-shortcut"
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
          >
            <Search size={14} /> Commands <kbd>Ctrl K</kbd>
          </button>
          <div className="policy">
            <ShieldCheck size={15} /> Zero additional cost
          </div>
        </header>
        <main key={page} className="content" hidden={loaded && (page === 'Terminal' || page === 'Workbench')}>
          {!loaded && <Empty>{notice?.error ? 'Workspace data is unavailable.' : 'Opening workspace…'}</Empty>}
          {loaded && page === 'Overview' && (
            <Overview
              data={data}
              go={go}
              launch={openLaunch}
              chat={() => openLaunch(undefined, undefined, 'chat')}
              importItems={importItems}
            />
          )}
          {loaded && page === 'Model hub' && (
            <ModelHub
              data={data}
              launch={openLaunch}
              run={run}
              pending={pending}
              saveReply={(query, project) => {
                setDraftReview({ query, project, provider: 'gemini', kind: 'research', saveReply: true })
                go('Research library', 'new')
              }}
            />
          )}
          {loaded && page === 'Agents' && (
            <Agents
              data={data}
              selected={selected}
              select={select}
              run={run}
              launch={openLaunch}
              importItems={importItems}
              guard={setGuard}
              pending={pending}
            />
          )}
          {loaded && page === 'Projects' && (
            <Projects
              data={data}
              selected={selected}
              select={select}
              run={run}
              launch={openLaunch}
              guard={setGuard}
              pending={pending}
              addTerminal={addTerminal}
            />
          )}
          {loaded && page === 'Skills' && <Skills data={data} refresh={() => void importItems('defaults')} />}
          {loaded && page === 'Research library' && (
            <Research
              data={data}
              selected={selected}
              select={select}
              run={run}
              copy={copy}
              guard={setGuard}
              pending={pending}
              initial={draftReview}
              launch={openLaunch}
            />
          )}
          {loaded && page === 'Project memory' && (
            <MemoryPage
              data={data}
              selected={selected}
              select={select}
              run={run}
              pending={pending}
              guard={setGuard}
            />
          )}
          {loaded && page === 'Task router' && (
            <Router
              data={data}
              run={run}
              pending={pending}
              go={go}
              launch={openLaunch}
              prepare={(value) => {
                setDraftReview(value)
                go('Research library', 'new')
              }}
            />
          )}
          {loaded && page === 'Providers' && <ProviderPage run={run} pending={pending} />}
          {loaded && page === 'Backup & Restore' && <BackupPage run={run} pending={pending} />}
        </main>
        {loaded && (
          <Workbench
            visible={page === 'Workbench'}
            data={data}
            go={go}
            run={run}
            sessions={terminals}
            add={addTerminal}
            dock={dock}
            setDock={setDock}
          />
        )}
        {loaded && (
          <TerminalWorkspace
            dockedProject={page === 'Workbench' ? benchProject : undefined}
            visible={page === 'Terminal' || (page === 'Workbench' && dock)}
            projects={data.projects}
            sessions={terminals}
            selected={terminalId}
            choose={setTerminalId}
            add={addTerminal}
            pending={pending}
            run={run}
            saveMemory={(session, memory) =>
              run(
                () => api.saveMemory({ ...memory, projectId: session.projectId ?? null }),
                'Project memory saved.',
                true,
              )
            }
            remove={(id) => setTerminals((previous) => previous.filter((item) => item.id !== id))}
          />
        )}
      </div>
      {notice && (
        <div role={notice.error ? 'alert' : 'status'} className={'notice' + (notice.error ? ' error' : '')}>
          {notice.error ? <CircleAlert size={18} /> : <Check size={18} />}
          <span>{notice.text}</span>
          <button className="icon-only" aria-label="Dismiss notification" onClick={() => setNotice(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {launching && (
        <LaunchDialog
          data={data}
          seed={launchSeed}
          close={() => setLaunching(false)}
          addTerminal={addTerminal}
          run={run}
          pending={pending}
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
