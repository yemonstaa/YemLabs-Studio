import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { BookOpen, Clipboard, Copy, Plus, SquareTerminal, X } from 'lucide-react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import type { Project, ProjectMemory, ShellKind, TerminalSession } from './contracts'
import '@xterm/xterm/css/xterm.css'
import './terminal.css'

type Run = (action: () => Promise<unknown>, success?: string) => Promise<boolean>
function Field({ name, children }: { name: string; children: ReactNode }) {
  return <label className="field"><span>{name}</span>{children}</label>
}

export function TerminalWorkspace({ dockedProject, visible, projects, sessions, selected, choose, add, remove, pending, run, saveMemory }: {
  dockedProject?:string; visible: boolean; projects: Project[]; sessions: TerminalSession[]; selected: string | null; pending: boolean;
  choose: (id: string) => void; add: (session: TerminalSession) => void; remove: (id: string) => void; run: Run;
  saveMemory: (session: TerminalSession, memory: Omit<ProjectMemory, 'id' | 'savedAt' | 'projectId'>) => Promise<boolean>;
}) {
  const [split,setSplit]=useState(false)
  const [shell, setShell] = useState<ShellKind>('powershell')
  const [folder, setFolder] = useState('')
  useEffect(()=>{if(dockedProject!==undefined)setFolder(dockedProject)},[dockedProject])
  const active = sessions.find((session) => session.id === selected) ?? sessions.at(-1)
  const second=split?sessions.find(s=>s.id!==active?.id):undefined
  const open = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run(async () => add(await window.studio.startShell(shell, folder || null)))
  }

  return <main hidden={!visible} className="content terminal-page">
    <section className="page-heading">
      <div><h1>Terminal</h1><p>Run local commands and use Codex inside Studio.</p></div>
    </section>
    <section className="panel terminal-panel" aria-label="Integrated terminal">
      <form className="terminal-start" aria-label="Open a shell" onSubmit={open}>
        <div className="field"><label htmlFor="terminal-shell">Shell</label>
          <select id="terminal-shell" value={shell} onChange={(e) => setShell(e.target.value as ShellKind)}>
            <option value="powershell">PowerShell</option><option value="cmd">Command Prompt</option>
          </select>
        </div>
        <div className="field"><label htmlFor="terminal-folder">Starting folder</label>
          <select id="terminal-folder" value={folder} onChange={(e) => setFolder(e.target.value)}>
            <option value="">Home folder</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </div>
        <button type="submit" className="primary" disabled={pending || sessions.length >= 6}><Plus size={17}/> New terminal</button>
      </form>
      {sessions.length>1&&<button className="split-toggle" aria-pressed={split} onClick={()=>setSplit(!split)}>{split?'Single pane':'Split panes'}</button>}
      <div className="terminal-tabs" aria-label="Terminal sessions">
        {sessions.map((session, index) => <button key={session.id} type="button"
          className={active?.id === session.id ? 'selected' : ''} aria-pressed={active?.id === session.id}
          aria-label={session.title + ' session ' + (index + 1)} onClick={() => choose(session.id)}>
          <SquareTerminal size={16}/><span>{session.title}</span>
        </button>)}
      </div>
      {!active && <div className="terminal-empty">
        <SquareTerminal size={37} strokeWidth={1.4}/>
        <h2>Open a terminal to begin</h2>
        <p>Choose a shell and starting folder above.</p>
      </div>}
      <div className={second?'pty-pair':'pty-single'}>{sessions.map((session) => <TerminalPane
        primary={active?.id===session.id} replace={s=>{remove(session.id);add({...session,...s})}} key={session.id} session={session} visible={visible && (active?.id === session.id || second?.id===session.id)}
        remove={remove} pending={pending} run={run} saveMemory={saveMemory}/>)}</div>
    </section>
  </main>
}

function TerminalPane({ session, primary, replace, visible, remove, run, pending, saveMemory }: {
  primary:boolean; replace:(s:TerminalSession)=>void; session: TerminalSession; visible: boolean; pending: boolean; remove: (id: string) => void; run: Run;
  saveMemory: (session: TerminalSession, memory: Omit<ProjectMemory, 'id' | 'savedAt' | 'projectId'>) => Promise<boolean>;
}) {
  const host = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal | null>(null)
  const [lastCommand,setLastCommand]=useState<number>()
  const [exitCode, setExitCode] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [selectedText, setSelectedText] = useState(false)
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [closeAfterSave, setCloseAfterSave] = useState(false)
  const [memory, setMemory] = useState({ title: '', summary: '', decisions: '', changedFiles: '', nextSteps: '' })
  const { id } = session

  useEffect(() => {
    const element = host.current
    if (!element) return
    const api = window.studio
    const fit = new FitAddon()
    const term = new Terminal({
      fontFamily: '"Cascadia Mono", Consolas, monospace', fontSize: 14, lineHeight: 1.15, scrollback: 2000,
      cursorBlink: true, theme: {
        background: getComputedStyle(element).getPropertyValue('--bg-rail').trim() || '#0d1017', foreground: '#e2edff', cursor: '#8ab4ff', selectionBackground: '#294675',
        black: '#121a28', blue: '#78a8ff', brightBlue: '#a3c4ff', brightBlack: '#8193ad'
      }
    })
    terminal.current = term
    term.loadAddon(fit)
    term.open(element)
    const onError = (failure: Error) => setError(failure.message.replace(/^Error invoking remote method '[^']+': Error: /, ''))
    const stopListen = api.onTerminalEvent((event) => {
      if (event.id !== id) return
      if ('data' in event) {
        if(event.lastCommandExitCode!==undefined)setLastCommand(event.lastCommandExitCode)
        term.write(event.data, () => void api.terminalAck(id, event.data.length).catch(onError))
      }
      else { setExitCode(event.exitCode); term.options.disableStdin = true }
    })
    const input = term.onData((data) => void api.terminalInput(id, data).catch(onError))
    const selection = term.onSelectionChange(() => setSelectedText(term.hasSelection()))
    const size = term.onResize(({ cols, rows }) => void api.terminalResize(id, cols, rows).catch(onError))
    const observer = new ResizeObserver(() => {
      if (element.clientWidth && element.clientHeight) fit.fit()
    })
    observer.observe(element)
    void api.terminalAttach(id).catch(onError)
    return () => {
      observer.disconnect()
      stopListen()
      input.dispose()
      selection.dispose()
      size.dispose()
      term.dispose()
      terminal.current = null
    }
  }, [id])

  useEffect(() => {
    if (visible && primary && exitCode === null) terminal.current?.focus()
  }, [visible, primary, exitCode])

  const action = async (label:string) => {
    const term=terminal.current
    if(!term)return
    if(label==='Clear'){term.clear();return}
    if(label==='Copy output'){const b=term.buffer.active;const output=Array.from({length:b.length},(_,i)=>b.getLine(i)?.translateToString(true)??'').join('\n').trimEnd();await window.studio.copy(output.slice(-990000));return}
    if(label==='Restart'){if(window.confirm('Restart this session and rerun its original command?'))replace(await window.studio.restartTerminal(id));return}
    const ctx=await window.studio.terminalContext(id)
    const selection=term.getSelection()||ctx.text
    if(!selection)throw new Error('Select terminal text or run a command first.')
    window.dispatchEvent(new CustomEvent('studio-attach-output',{detail:{directory:ctx.directory,text:ctx.directory+' · '+(ctx.exitCode===null?'running':'exit '+ctx.exitCode)+'\n'+selection.slice(-8000)}}))
  }
  useEffect(()=>{if(!visible||!primary)return;const listener=(e:Event)=>void run(()=>action((e as CustomEvent<string>).detail));window.addEventListener('studio-terminal-action',listener);return()=>window.removeEventListener('studio-terminal-action',listener)})
  const stop = async () => {
    if (exitCode === null && !window.confirm('Close this running terminal session?')) return
    if (session.isCodex && session.projectId) {
      setCloseAfterSave(true)
      setMemoryOpen(true)
    } else if (await run(() => window.studio.terminalClose(id))) remove(id)
  }

  const closeSession = async () => {
    if (await run(() => window.studio.terminalClose(id))) remove(id)
  }

  const saveNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!await saveMemory(session, memory)) return
    setMemoryOpen(false)
    if (closeAfterSave) await closeSession()
  }

  return <div className="terminal-session" hidden={!visible}>
    <div className="terminal-toolbar">
      <div className="terminal-details"><span className={'terminal-state' + (exitCode === null ? ' live' : '')}>
        {exitCode === null ? 'Running' : 'Exited (' + exitCode + ')'}
      </span>{exitCode===null&&lastCommand!==undefined&&<small>Last exit {lastCommand}</small>}{session.effort !== undefined && <span className="terminal-effort" title="Reasoning at launch">
        {session.effort ? session.effort + ' reasoning' : 'Codex default'}
      </span>}<span className="terminal-directory" title={session.directory}>{session.directory}</span></div>
      <div className="terminal-tools">
        <details className="terminal-more"><summary aria-label="Terminal actions">Actions ▾</summary><div>{['Clear','Copy output','Send last error','Restart'].map(label=><button key={label} onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');void run(()=>action(label))}}>{label==='Send last error'?(selectedText?'Send selection to Codex':'Send last error to Codex'):label}</button>)}</div></details>
        {session.isCodex && session.projectId && <button type="button" aria-label="Save project memory" title="Save project memory"
          className="icon-only" disabled={pending} onClick={() => { setCloseAfterSave(false); setMemoryOpen(true) }}><BookOpen size={16}/></button>}
        <button className="icon-only" type="button" aria-label="Copy selection" title="Copy selection"
          disabled={!selectedText} onClick={() => {
            const selection = terminal.current?.getSelection()
            if (selection) void run(() => window.studio.copy(selection))
          }}><Copy size={16}/></button>
        <button className="icon-only" type="button" aria-label="Paste into terminal" title="Paste into terminal"
          disabled={exitCode !== null} onClick={() => void run(async () => {
            const value = await window.studio.terminalClipboard()
            terminal.current?.paste(value)
            terminal.current?.focus()
          })}><Clipboard size={16}/></button>
        <button className="icon-only" type="button" aria-label="Close terminal session" title="Close terminal session"
          disabled={pending} onClick={() => void stop()}><X size={17}/></button>
      </div>
    </div>
    {error && <p className="terminal-error" role="alert">{error}</p>}
    <div className="terminal-screen" aria-label={session.title + ' terminal'}><div className="terminal-emulator" ref={host}/></div>
    {memoryOpen && <dialog className="modal" ref={(node) => { if (node && !node.open) node.showModal() }} aria-labelledby={'memory-heading-' + id}>
      <form onSubmit={(event) => void saveNote(event)}>
        <div className="section-heading"><h2 id={'memory-heading-' + id}><BookOpen size={18}/> Save project memory</h2>
          <button type="button" className="icon-only" aria-label="Cancel memory note" onClick={() => setMemoryOpen(false)}><X size={18}/></button></div>
        <p className="description">Studio does not read your Codex chat. Write a short note in your own words; avoid passwords, API keys, and secrets.</p>
        <Field name="Note title"><input required maxLength={160} value={memory.title} onChange={(e) => setMemory({ ...memory, title: e.target.value })} placeholder="What was this session about?"/></Field>
        <Field name="What should the next session know?"><textarea required rows={4} maxLength={6000} value={memory.summary} onChange={(e) => setMemory({ ...memory, summary: e.target.value })} placeholder="Summarize the goal and current state."/></Field>
        <Field name="Important decisions"><textarea rows={2} maxLength={4000} value={memory.decisions} onChange={(e) => setMemory({ ...memory, decisions: e.target.value })}/></Field>
        <Field name="Files changed"><textarea rows={2} maxLength={4000} value={memory.changedFiles} onChange={(e) => setMemory({ ...memory, changedFiles: e.target.value })}/></Field>
        <Field name="Next steps"><textarea rows={2} maxLength={4000} value={memory.nextSteps} onChange={(e) => setMemory({ ...memory, nextSteps: e.target.value })}/></Field>
        <div className="form-footer">{closeAfterSave && <button type="button" disabled={pending} onClick={() => { setMemoryOpen(false); void closeSession() }}>Close without saving</button>}
          <button className="primary" disabled={pending || !memory.title.trim() || !memory.summary.trim()}><BookOpen size={16}/>{closeAfterSave ? 'Save & close' : 'Save note'}</button></div>
      </form>
    </dialog>}
  </div>
}
