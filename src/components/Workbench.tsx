import { Command, Folder, GitPullRequest, ListTree, Play, SquareTerminal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Preferences, Snapshot, TerminalSession } from '../contracts'
import { projectActions } from '../contracts'
import type { Activity, Autonomy, Checkpoint, WorkMode, WorkResult } from '../workbench-types'
import { expandRecipe, recipeParameters, starterRecipes } from '../workflows'
import { AgentTimeline } from './AgentTimeline'
import type { StudioCommand } from './CommandPalette'
import { CommandPalette } from './CommandPalette'
import { DiffDrawer } from './DiffDrawer'
import { InspectorPanel } from './InspectorPanel'
import { ProjectRail } from './ProjectRail'
import { PromptComposer } from './PromptComposer'
import type { Go, Run } from './shared'
import { api, nav } from './shared'

type Recipe = { name: string; prompt: string }
export function Workbench({
  visible,
  data,
  go,
  run,
  sessions,
  add,
  dock,
  setDock,
}: {
  visible: boolean
  data: Snapshot
  go: Go
  run: Run
  sessions: TerminalSession[]
  add: (s: TerminalSession) => void
  dock: boolean
  setDock: (v: boolean) => void
}) {
  const [id, setId] = useState(''),
    [mode, setMode] = useState<WorkMode>('plan'),
    [diff, setDiff] = useState(false)
  const [prefs, setPrefs] = useState<Preferences>({ pins: [], collapsed: false, recipes: [] }),
    [text, setText] = useState(''),
    [auto, setAuto] = useState<Autonomy>('ask')
  const [files, setFiles] = useState<string[]>([]),
    [git, setGit] = useState(false),
    [terminal, setTerminal] = useState('')
  const [events, setEvents] = useState<Activity[]>([]),
    [history, setHistory] = useState<Checkpoint[]>([]),
    [result, setResult] = useState<WorkResult>()
  const [busy, setBusy] = useState(false),
    [palette, setPalette] = useState(false),
    [recipe, setRecipe] = useState<Recipe>(),
    [values, setValues] = useState<Record<string, string>>({})
  const [settings, setSettings] = useState<'' | 'recipe' | 'model'>(''),
    [name, setName] = useState(''),
    [model, setModel] = useState('')
  const [exited, setExited] = useState<Set<string>>(new Set())
  const project = data.projects.find((p) => p.id === id) ?? data.projects[0],
    key = project?.id ?? ''
  const current = useRef(key)
  current.current = key
  useEffect(() => {
    if (visible) window.dispatchEvent(new CustomEvent('studio-project', { detail: key }))
  }, [key, visible])
  const locked = busy || !!result?.hunks.length
  const save = (p: Preferences) => {
    setPrefs(p)
    void run(() => api.savePreferences(p))
  }
  const refresh = async () => {
    if (!key) return
    const [items, points, state] = await Promise.all([
      api.workActivity(key),
      api.checkpoints(key),
      api.workState(key),
    ])
    if (current.current === key) {
      setEvents(items)
      setHistory(points)
      setResult(state.result)
      setBusy(state.busy)
      if (state.result?.hunks.length) setDiff(true)
    }
  }
  useEffect(() => {
    void run(async () => setPrefs(await api.preferences()))
  }, [])
  useEffect(() => {
    setEvents([])
    setHistory([])
    setResult(undefined)
    setFiles([])
    setGit(false)
    setText('')
    setTerminal('')
    setDiff(false)
    if (key) void run(refresh)
  }, [key])
  useEffect(() => {
    if (!busy) return
    let stopped = false
    const timer = setInterval(
      () =>
        void api.workActivity(key).then(
          (items) => {
            if (!stopped) {
              setEvents(items)
              void api.workState(key).then(
                (s) => {
                  if (!stopped && !s.busy) void refresh()
                },
                () => {},
              )
            }
          },
          () => {},
        ),
      450,
    )
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [busy, key])
  useEffect(
    () =>
      api.onTerminalEvent((e) => {
        if ('exitCode' in e) setExited((prev) => new Set([...prev, e.id]))
      }),
    [],
  )
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.repeat) {
        e.preventDefault()
        if (!document.querySelector('dialog[open]:not(.cmd-palette)')) setPalette((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const inbound = useRef<{ project: string; text: string } | null>(null)
  useEffect(() => {
    const take = (e: Event) => {
      const d = (e as CustomEvent<{ directory: string; text: string }>).detail
      const target = data.projects.find((p) => p.path.toLowerCase() === d.directory.toLowerCase())
      if (!target) {
        void run(async () => {
          throw Error('Register the terminal folder as a project first.')
        })
        return
      }
      if (locked && target.id !== key) {
        void run(async () => {
          throw Error('Finish the current review before switching projects.')
        })
        return
      }
      go('Workbench')
      if (target.id !== key) {
        inbound.current = { project: target.id, text: d.text }
        setId(target.id)
      } else {
        setTerminal(d.text)
        setText((t) => t || 'Diagnose this terminal output.')
      }
    }
    window.addEventListener('studio-attach-output', take)
    return () => window.removeEventListener('studio-attach-output', take)
  }, [key, locked, data, go])
  useEffect(() => {
    if (inbound.current?.project === key) {
      setTerminal(inbound.current.text)
      setText('Diagnose this terminal output.')
      inbound.current = null
    }
  }, [key])
  const switchProject = (next: string) => {
    if (next !== key && !locked && (!text || window.confirm('Discard this project prompt and switch?')))
      setId(next)
  }
  useEffect(() => {
    if (visible && key) void refresh().catch(() => {})
  }, [visible, key, sessions.length, exited])
  const attach = () => {
    void run(async () => {
      const a = await api.chooseContext(key)
      if (current.current === key) setFiles((f) => [...new Set([...f, ...a])].slice(0, 12))
    })
  }
  const attachTerminal = () => {
    if (terminal) {
      setTerminal('')
      return
    }
    void run(async () => {
      const s = sessions.filter((s) => s.directory.toLowerCase() === project?.path.toLowerCase()).at(-1)
      if (!s) throw Error('Open a terminal in this project first.')
      const c = await api.terminalContext(s.id)
      if (current.current === key)
        setTerminal(c.directory + '\n' + (c.exitCode === null ? 'Running' : 'Exit ' + c.exitCode) + '\n' + c.text)
    })
  }
  const submit = async () => {
    if (!key || locked || !text.trim()) return
    setBusy(true)
    try {
      await run(async () => {
        const value = await api.workRun({
          projectId: key,
          mode,
          autonomy: auto,
          prompt: text,
          files,
          git,
          terminal,
          model,
        })
        setResult(value)
        setDiff(value.hunks.length > 0)
      })
    } finally {
      setBusy(false)
      await run(refresh)
    }
  }
  const apply = (ids: number[]) => {
    if (!result || busy) return
    setBusy(true)
    void run(async () => {
      await api.workApply(key, result.proposalId, ids)
      setResult({ ...result, hunks: [] })
      setDiff(false)
      await refresh()
    }).finally(() => setBusy(false))
  }
  const restore = (c: Checkpoint) => {
    if (!locked && window.confirm('Restore the affected files from “' + c.title + '”?'))
      void run(async () => {
        await api.restoreCheckpoint(key, c.id)
        await refresh()
      }, 'Checkpoint restored.')
  }
  const beginRecipe = (r: Recipe) => {
    go('Workbench')
    setSettings('')
    setValues({})
    if (recipeParameters(r.prompt).length) setRecipe(r)
    else setText(r.prompt)
  }
  const commands: StudioCommand[] = [
    ...nav.map((n) => ({ group: 'Navigate', label: n.label, run: () => go(n.label) })),
    { group: 'Provider', label: 'Gemini research handoff', run: () => go('Model hub') },
    {
      group: 'Provider',
      label: 'Switch Codex model',
      run: () => {
        go('Workbench')
        setName(model)
        setRecipe(undefined)
        setSettings('model')
      },
    },
    ...[...starterRecipes, ...prefs.recipes].map((r) => ({
      group: 'Recipe',
      label: r.name,
      run: () => beginRecipe(r),
    })),
    {
      group: 'Recipe',
      label: 'Save current prompt as recipe',
      run: () => {
        go('Workbench')
        setName('')
        setRecipe(undefined)
        setSettings('recipe')
      },
    },
    ...projectActions.map((a) => ({
      group: project?.name || 'Project',
      label: a[0].toUpperCase() + a.slice(1) + ' project',
      run: () => {
        if (a === 'clean' && !window.confirm('Clean generated project build files?')) return
        void run(async () => add(await api.runProjectAction(key, a)))
      },
    })),
    {
      group: 'Terminal',
      label: 'New project terminal',
      run: () => void run(async () => add(await api.startShell('powershell', key || null))),
    },
    ...(sessions.length ? ['Clear', 'Copy output', 'Send last error', 'Restart'] : []).map((label) => ({
      group: 'Terminal',
      label,
      run: () => {
        go('Terminal')
        setTimeout(() => window.dispatchEvent(new CustomEvent('studio-terminal-action', { detail: label })), 50)
      },
    })),
    ...history.map((c) => ({
      group: 'Restore checkpoint',
      label: c.title + ' · ' + c.id.slice(0, 7),
      run: () => restore(c),
    })),
  ]
  return (
    <>
      <div className="bench-shell" hidden={!visible}>
        <ProjectRail
          projects={data.projects}
          selected={key}
          select={switchProject}
          prefs={prefs}
          save={save}
          status={(id) =>
            id === key && busy
              ? 'running'
              : id === key && result?.hunks.length
                ? 'review'
                : sessions.some((s) => s.projectId === id && s.action && !exited.has(s.id))
                  ? 'running'
                  : sessions.some((s) => s.projectId === id && !exited.has(s.id))
                    ? 'active'
                    : 'idle'
          }
          home={() => go('Overview')}
          manage={() => go('Projects', 'new')}
        />
        <div className="bench-body">
          <div className="bench-path">
            <span>
              <Folder size={15} />
              {project?.name || 'Workbench'}
            </span>
            <button onClick={() => setPalette(true)}>
              <Command size={14} />
              Commands <kbd>Ctrl K</kbd>
            </button>
          </div>
          <div className="bench-grid">
            <div className="bench-center">
              <div className="bench-heading">
                <div>
                  <small>Project workbench</small>
                  <h1>{project?.name || 'Open a project'}</h1>
                </div>
                <button aria-label="Dock terminal" aria-pressed={dock} onClick={() => setDock(!dock)}>
                  <SquareTerminal size={16} />
                </button>
              </div>
              <div className="mode-bar">
                {(['plan', 'act', 'diff'] as const).map((m) => {
                  const Icon = m === 'plan' ? ListTree : m === 'act' ? Play : GitPullRequest
                  return (
                    <button
                      key={m}
                      aria-pressed={diff ? m === 'diff' : mode === m}
                      disabled={busy}
                      onClick={() => {
                        setDiff(m === 'diff')
                        if (m !== 'diff') setMode(m)
                      }}
                    >
                      <Icon size={15} />
                      {m === 'plan' ? 'Plan' : m === 'act' ? 'Act' : 'Diff Review'}
                      {m === 'diff' && !!result?.hunks.length && ' · ' + result.hunks.length}
                    </button>
                  )
                })}
              </div>
              {diff ? (
                <DiffDrawer key={result?.proposalId} hunks={result?.hunks || []} apply={apply} busy={busy} />
              ) : (
                <AgentTimeline events={events} busy={busy} brief={project?.brief} choose={setText} />
              )}
              {recipe && (
                <form
                  className="inline-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    setText(expandRecipe(recipe.prompt, values))
                    setRecipe(undefined)
                  }}
                >
                  <strong>{recipe.name}</strong>
                  {recipeParameters(recipe.prompt).map((k) => (
                    <label key={k}>
                      {k}
                      <input
                        required
                        value={values[k] || ''}
                        onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                      />
                    </label>
                  ))}
                  <button>Use recipe</button>
                  <button type="button" onClick={() => setRecipe(undefined)}>
                    Cancel
                  </button>
                </form>
              )}
              {settings && (
                <form
                  className="inline-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (settings === 'model') setModel(name.trim())
                    else
                      save({
                        ...prefs,
                        recipes: [
                          ...prefs.recipes.filter((r) => r.name !== name.trim()),
                          { name: name.trim(), prompt: text },
                        ],
                      })
                    setSettings('')
                  }}
                >
                  <label>
                    {settings === 'model' ? 'Codex model ID (empty uses default)' : 'Recipe name'}
                    <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <button disabled={settings === 'recipe' && (!name.trim() || !text.trim())}>Save</button>
                  <button type="button" onClick={() => setSettings('')}>
                    Cancel
                  </button>
                </form>
              )}
              {!diff && (
                <PromptComposer
                  text={text}
                  set={setText}
                  mode={mode}
                  autonomy={auto}
                  policy={setAuto}
                  files={files}
                  drop={(f) => setFiles(files.filter((p) => p !== f))}
                  attach={attach}
                  git={git}
                  toggleGit={() => setGit(!git)}
                  terminal={terminal}
                  toggleTerminal={attachTerminal}
                  submit={() => void submit()}
                  cancel={() => void run(() => api.workCancel(key))}
                  busy={busy}
                  blocked={!project || !!result?.hunks.length}
                  usage={result}
                />
              )}
            </div>
            <InspectorPanel
              model={model}
              project={project}
              agent={data.agents.find((a) => a.id === project?.agentId)?.name}
              history={history}
              restore={(id) => {
                const c = history.find((h) => h.id === id)
                if (c) restore(c)
              }}
              busy={locked}
              terminal={() => setDock(!dock)}
            />
          </div>
        </div>
      </div>
      {palette && <CommandPalette commands={commands} close={() => setPalette(false)} />}
    </>
  )
}
