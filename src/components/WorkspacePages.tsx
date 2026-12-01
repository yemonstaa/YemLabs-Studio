import { ArrowDownToLine, ArrowUpRight, BookOpen, FileText, FolderOpen, FolderPlus, Plus } from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import type {
  Agent,
  Project,
  ProjectAction,
  ProjectBuildTool,
  ProjectMemory,
  ProjectRemoval,
  ReasoningPolicy,
  Snapshot,
  TerminalSession,
} from '../contracts'
import { projectActions, projectBriefLimit } from '../contracts'

import { previewProjectPath, projectFolderError } from '../project-folders'

import {
  allowDelete,
  api,
  EditorProps,
  Empty,
  Field,
  Heading,
  Import,
  Launch,
  ListItem,
  OptionProjects,
  reasoningOptions,
  Run,
  SearchBox,
  useDraftGuard,
} from './shared'
export function Agents({
  data,
  selected,
  select,
  run,
  pending,
  launch,
  importItems,
  guard,
}: EditorProps & { launch: Launch; importItems: Import }) {
  const agent = data.agents.find((item) => item.id === selected)
  const draft = selected === 'new'
  return (
    <>
      <Heading
        title="Agents"
        action={
          <div className="actions">
            <button onClick={() => void importItems('file')}>
              <ArrowDownToLine size={16} /> Import AGENTS.md
            </button>
          </div>
        }
      >
        Manage your development profiles and their Markdown instructions.
      </Heading>
      <div className="split">
        <section className="panel picker">
          <AgentPicker agents={data.agents} selected={selected} select={select} />
        </section>
        {agent || draft ? (
          <AgentEditor
            key={agent?.id ?? 'new'}
            agent={agent}
            run={run}
            pending={pending}
            launch={launch}
            guard={guard}
            close={() => select(null)}
          />
        ) : (
          <section className="panel blank-panel">
            <FileText size={32} />
            <Empty>Choose an agent to edit its instructions.</Empty>
          </section>
        )}
      </div>
    </>
  )
}
function AgentPicker({
  agents,
  selected,
  select,
}: {
  agents: Agent[]
  selected: string | null
  select: EditorProps['select']
}) {
  const [q, setQ] = useState('')
  const choose = select
  return (
    <>
      <button className="primary full" onClick={() => choose('new')}>
        <Plus size={17} /> New agent
      </button>
      <SearchBox value={q} set={setQ} label="Search agents" />
      {agents
        .filter((a) => (a.name + ' ' + a.role).toLowerCase().includes(q.toLowerCase()))
        .map((a) => (
          <ListItem
            key={a.id}
            title={a.name}
            detail={a.role}
            selected={selected === a.id}
            onClick={() => choose(a.id)}
          />
        ))}
    </>
  )
}
function AgentEditor({
  agent,
  close,
  run,
  pending,
  launch,
  guard,
}: {
  agent?: Agent
  close: () => void
  run: Run
  pending: boolean
  launch: Launch
  guard: EditorProps['guard']
}) {
  const initial = {
    name: agent?.name ?? '',
    role: agent?.role ?? '',
    instructions: agent?.instructions ?? '',
    reasoning: agent?.reasoning ?? 'auto',
  }
  const [form, set] = useState(initial)
  const dirty = Object.keys(initial).some(
    (key) => initial[key as keyof typeof initial] !== form[key as keyof typeof initial],
  )
  useDraftGuard(dirty, guard)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if ((await run(() => api.saveAgent({ ...form, id: agent?.id }), 'Agent saved.', true)) && !agent) close()
  }
  return (
    <form className="panel editor" onSubmit={save} data-unsaved={dirty}>
      <div className="section-heading">
        <h2>{agent ? agent.name : 'New agent'}</h2>
        {agent && (
          <button type="button" onClick={() => launch(agent.id)}>
            <ArrowUpRight size={15} /> Launch Codex
          </button>
        )}
      </div>
      <div className="fields-two">
        <Field name="Agent name">
          <input
            required
            maxLength={120}
            value={form.name}
            onChange={(e) => set({ ...form, name: e.target.value })}
          />
        </Field>
        <Field name="Role">
          <input
            required
            maxLength={150}
            value={form.role}
            onChange={(e) => set({ ...form, role: e.target.value })}
          />
        </Field>
      </div>
      {agent?.source && (
        <p className="source">
          <FileText size={15} />
          <span title={agent.source}>Imported from {agent.source}</span>
        </p>
      )}
      <Field name="Default reasoning">
        <select
          value={form.reasoning}
          onChange={(e) => set({ ...form, reasoning: e.target.value as ReasoningPolicy })}
        >
          {reasoningOptions}
        </select>
      </Field>
      <Field name="AGENTS.md instructions">
        <textarea
          className="markdown"
          rows={16}
          value={form.instructions}
          onChange={(e) => set({ ...form, instructions: e.target.value })}
          spellCheck={false}
        />
      </Field>
      <div className="form-footer">
        {agent && (
          <button
            type="button"
            className="danger"
            disabled={pending}
            onClick={async () => {
              if (
                allowDelete(agent.name) &&
                (await run(() => api.remove('agent', agent.id), 'Agent removed from Studio.', true))
              )
                close()
            }}
          >
            Remove agent
          </button>
        )}
        <button className="primary" disabled={pending || !dirty}>
          Save instructions
        </button>
      </div>
    </form>
  )
}

export function Projects({
  data,
  selected,
  select,
  run,
  pending,
  launch,
  guard,
  addTerminal,
}: EditorProps & { launch: Launch; addTerminal: (session: TerminalSession) => void }) {
  const project = data.projects.find((item) => item.id === selected)
  const choose = select
  return (
    <>
      <Heading
        title="Projects"
        action={
          <button className="primary" onClick={() => choose('new')}>
            <Plus size={16} /> Add project
          </button>
        }
      >
        Create a project folder or register one you already have.
      </Heading>
      <div className="split">
        <section className="panel picker">
          {data.projects.map((item) => (
            <ListItem
              key={item.id}
              title={item.name}
              detail={item.path}
              selected={selected === item.id}
              onClick={() => choose(item.id)}
            />
          ))}
          {!data.projects.length && <Empty>No project folders added yet.</Empty>}
        </section>
        {project || selected === 'new' ? (
          <ProjectEditor
            key={project?.id ?? 'new'}
            data={data}
            project={project}
            close={() => select(null)}
            run={run}
            pending={pending}
            launch={launch}
            guard={guard}
            addTerminal={addTerminal}
          />
        ) : (
          <section className="panel blank-panel">
            <FolderOpen size={32} />
            <Empty>Add or choose a project to see its settings.</Empty>
          </section>
        )}
      </div>
    </>
  )
}
function ProjectEditor({
  data,
  project,
  close,
  run,
  pending,
  launch,
  guard,
  addTerminal,
}: {
  data: Snapshot
  project?: Project
  close: () => void
  run: Run
  pending: boolean
  launch: Launch
  guard: EditorProps['guard']
  addTerminal: (session: TerminalSession) => void
}) {
  const initial = {
    name: project?.name ?? '',
    path: project?.path ?? '',
    agentId: project?.agentId ?? null,
    brief: project?.brief ?? '',
  }
  const [form, set] = useState(initial)
  const [mode, setMode] = useState<'create' | 'existing'>(project ? 'existing' : 'create')
  const [parent, setParent] = useState(data.projectsRoot)
  const [removal, setRemoval] = useState<ProjectRemoval | null>(null)
  const createFolder = mode === 'create'
  const location = createFolder ? parent : form.path
  const folderError = createFolder ? projectFolderError(form.name) : null
  const dirty =
    Object.keys(initial).some(
      (key) => initial[key as keyof typeof initial] !== form[key as keyof typeof initial],
    ) ||
    (!project && parent !== data.projectsRoot)
  useDraftGuard(dirty, guard)
  const pick = () =>
    run(async () => {
      const path = await api.pickFolder()
      if (!path) return
      if (createFolder) setParent(path)
      else set({ ...form, path, name: form.name || path.split(/[\\/]/).at(-1) || path })
    })
  return (
    <>
      <form
        className="panel editor"
        onSubmit={async (event) => {
          event.preventDefault()
          if (
            (await run(
              () => api.saveProject({ ...form, path: location, id: project?.id, createFolder }),
              createFolder ? 'Project folder created.' : 'Project saved.',
              true,
            )) &&
            !project
          )
            close()
        }}
        data-unsaved={dirty}
      >
        <div className="section-heading">
          <h2>{project?.name ?? 'Add a project'}</h2>
          {project && (
            <button type="button" onClick={() => launch(undefined, project.id)}>
              <ArrowUpRight size={15} /> Launch Codex
            </button>
          )}
        </div>
        {project && (
          <ProjectResume
            project={project}
            checkpoint={data.memories.find((item) => item.projectId === project.id)}
            disabled={dirty || pending}
            launch={launch}
          />
        )}
        {project && (
          <ProjectActions
            key={project.path}
            project={project}
            blocked={dirty || pending}
            run={run}
            addTerminal={addTerminal}
          />
        )}
        {!project && (
          <Field name="Project folder setup">
            <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="create">Create a folder from the project name</option>
              <option value="existing">Use an existing folder</option>
            </select>
          </Field>
        )}
        <Field name="Project name">
          <input
            required
            maxLength={120}
            value={form.name}
            onChange={(e) => set({ ...form, name: e.target.value })}
          />
        </Field>
        {form.name.trim() && folderError && (
          <p className="project-name-error" role="alert">
            {folderError}
          </p>
        )}
        <div className="field">
          <label htmlFor="project-path">{createFolder ? 'Projects folder' : 'Local folder'}</label>
          <div className="input-row">
            <input
              id="project-path"
              required
              value={location}
              onChange={(e) => {
                if (createFolder) setParent(e.target.value)
                else set({ ...form, path: e.target.value })
              }}
            />
            <button type="button" onClick={() => void pick()}>
              <FolderOpen size={16} /> Browse
            </button>
          </div>
        </div>
        {createFolder && !folderError && parent.trim() && (
          <div className="project-path-preview">
            <FolderPlus size={17} />
            <div>
              <span>Studio will create</span>
              <strong>{previewProjectPath(parent, form.name)}</strong>
            </div>
          </div>
        )}
        <Field name="Default agent">
          <select value={form.agentId ?? ''} onChange={(e) => set({ ...form, agentId: e.target.value || null })}>
            <option value="">Project instructions only</option>
            {data.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field name="Project brief">
          <textarea
            rows={6}
            maxLength={projectBriefLimit}
            value={form.brief}
            onChange={(e) => set({ ...form, brief: e.target.value })}
            placeholder={'Current goal:\nKey decisions:\nRelevant files:\nNext step:'}
          />
        </Field>
        <p className="description">
          Keep this summary current for the next agent. It stays local until you include it in a session or
          handoff.
        </p>
        <div className="form-footer">
          {project && (
            <button
              className="danger"
              type="button"
              disabled={pending}
              onClick={() => void run(async () => setRemoval(await api.previewProjectRemoval(project.id)))}
            >
              Remove project
            </button>
          )}
          <button className="primary" disabled={pending || !dirty || !!folderError || !location.trim()}>
            {createFolder ? 'Create project' : 'Save project'}
          </button>
        </div>
      </form>
      {removal && (
        <dialog
          className="modal"
          ref={(node) => {
            if (node && !node.open) node.showModal()
          }}
          onCancel={(event) => {
            event.preventDefault()
            if (!pending) setRemoval(null)
          }}
          aria-labelledby="remove-project-heading"
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              const recycled = removal.action === 'recycle'
              if (
                await run(
                  () => api.removeProject(removal.id, removal.action, removal.path),
                  recycled ? 'Project moved to the Recycle Bin.' : 'Project entry removed.',
                  true,
                )
              ) {
                setRemoval(null)
                close()
              }
            }}
          >
            <h2 id="remove-project-heading">Remove {removal.name}?</h2>
            <p className="description">{removal.reason}</p>
            <div className="project-path-preview">
              <FolderOpen size={16} />
              <strong>{removal.path}</strong>
            </div>
            <div className="form-footer removal-actions">
              <button autoFocus type="button" disabled={pending} onClick={() => setRemoval(null)}>
                Cancel
              </button>
              <button className="danger" disabled={pending}>
                {removal.action === 'recycle' ? 'Move to Recycle Bin' : 'Remove entry'}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  )
}

const actionLabels: Record<ProjectAction, string> = {
  build: 'Build',
  clean: 'Clean',
  debug: 'Debug',
  test: 'Test',
}

function ProjectResume({
  project,
  checkpoint,
  disabled,
  launch,
}: {
  project: Project
  checkpoint?: ProjectMemory
  disabled: boolean
  launch: Launch
}) {
  const nextStep =
    checkpoint?.nextSteps.trim() || project.brief?.match(/^\s*next steps?\s*:[ \t]*([^\r\n]+)/im)?.[1]?.trim()
  const result = project.lastBuild
  return (
    <section className="project-actions project-resume" aria-label="Resume work">
      <div className="section-heading">
        <h3>Resume work</h3>
        <button
          type="button"
          className="primary"
          disabled={disabled}
          onClick={() =>
            launch(
              undefined,
              project.id,
              'project',
              'Review the project context and current files, then suggest the next step. Wait for my approval before editing.',
              true,
              true,
              true,
            )
          }
        >
          Resume in Codex <ArrowUpRight size={15} />
        </button>
      </div>
      <dl>
        <div>
          <dt>Latest checkpoint</dt>
          <dd>
            {checkpoint ? (
              <>
                {checkpoint.title} <small>· {new Date(checkpoint.savedAt).toLocaleDateString()}</small>
              </>
            ) : (
              'No checkpoint yet'
            )}
          </dd>
        </div>
        <div>
          <dt>Next step</dt>
          <dd>{nextStep || 'Add a next step in the project brief or a checkpoint.'}</dd>
        </div>
        <div>
          <dt>Last build</dt>
          <dd>
            {result ? (
              <>
                <strong>{result.exitCode === 0 ? 'Passed' : 'Failed (exit ' + result.exitCode + ')'}</strong>
                <small>
                  {' '}
                  · {result.mode === 'debug' ? 'Debug build · ' : ''}
                  {new Date(result.finishedAt).toLocaleString()}
                </small>
              </>
            ) : (
              'No build recorded yet'
            )}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function ProjectActions({
  project,
  blocked,
  run,
  addTerminal,
}: {
  project: Project
  blocked: boolean
  run: Run
  addTerminal: (session: TerminalSession) => void
}) {
  const [tool, setTool] = useState<ProjectBuildTool | null | undefined>()
  const [error, setError] = useState(false)
  const [scan, refresh] = useState(0)
  useEffect(() => {
    let active = true
    setTool(undefined)
    setError(false)
    void api.getProjectBuildTool(project.id).then(
      (result) => {
        if (active) setTool(result)
      },
      () => {
        if (active) {
          setTool(null)
          setError(true)
        }
      },
    )
    return () => {
      active = false
    }
  }, [project.id, scan])
  return (
    <section className="project-actions" aria-label="Project actions">
      <div className="section-heading">
        <h3>Project actions</h3>
        {tool ? (
          <span className="tag">{tool} wrapper</span>
        ) : (
          <button type="button" disabled={blocked || tool === undefined} onClick={() => refresh(scan + 1)}>
            Rescan
          </button>
        )}
      </div>
      <div className="actions">
        {projectActions.map((action) => (
          <button
            type="button"
            key={action}
            className={action === 'build' ? 'primary' : undefined}
            disabled={blocked || !tool}
            onClick={() => {
              if (
                action === 'clean' &&
                !window.confirm(`Run ${tool} clean for ${project.name}? This removes generated build files.`)
              )
                return
              void run(async () => addTerminal(await api.runProjectAction(project.id, action)))
            }}
          >
            {actionLabels[action]}
          </button>
        ))}
      </div>
      <p className="description">
        {tool
          ? 'Debug builds with detailed logs. Test runs automated checks in the integrated terminal.'
          : tool === undefined
            ? 'Checking for a build wrapper…'
            : error
              ? 'Studio couldn’t read this project folder.'
              : 'Add a Gradle or Maven Windows wrapper to a project on a drive, then rescan.'}
      </p>
    </section>
  )
}

export function Skills({ data, refresh }: { data: Snapshot; refresh: () => void }) {
  const [query, setQuery] = useState('')
  const [id, select] = useState<string | null>(null)
  const shown = data.skills.filter((item) =>
    (item.name + ' ' + item.description).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const skill = shown.find((item) => item.id === id) ?? shown[0]
  return (
    <>
      <Heading
        title="Skills"
        action={
          <button onClick={refresh}>
            <ArrowDownToLine size={16} /> Import new skills
          </button>
        }
      >
        Browse local SKILL.md copies from your installed skills folder.
      </Heading>
      <div className="split">
        <section className="panel picker">
          <SearchBox value={query} set={setQuery} label="Search skills" />
          {shown.map((item) => (
            <ListItem
              key={item.id}
              title={item.name}
              selected={skill?.id === item.id}
              onClick={() => select(item.id)}
            />
          ))}
          {!shown.length && <Empty>No matching skills.</Empty>}
        </section>
        {skill && (
          <section className="panel editor">
            <div className="section-heading">
              <h2>{skill.name}</h2>
            </div>
            {skill.description && <p className="description">{skill.description}</p>}
            <p className="source">
              <FileText size={15} />
              <span title={skill.source}>{skill.source}</span>
            </p>
            <pre className="markdown preview" tabIndex={0}>
              {skill.content}
            </pre>
          </section>
        )}
      </div>
    </>
  )
}

export function MemoryPage({ data, selected, select, run, pending, guard }: EditorProps) {
  const [q, setQ] = useState('')
  const memories = data.memories.filter((item) =>
    [item.title, item.summary, item.decisions, item.changedFiles, item.nextSteps].some((value) =>
      value.toLowerCase().includes(q.trim().toLowerCase()),
    ),
  )
  const memory = data.memories.find((item) => item.id === selected)
  return (
    <>
      <Heading
        title="Project memory"
        action={
          <button className="primary" onClick={() => select('new')}>
            <Plus size={16} /> Save a note
          </button>
        }
      >
        Save short project notes for future sessions. Notes stay on this device; Codex can include the latest three
        when you launch that project.
      </Heading>
      <div className="split">
        <section className="panel picker">
          <SearchBox value={q} set={setQ} label="Search project memory" />
          {memories.map((item) => (
            <ListItem
              key={item.id}
              title={item.title}
              detail={
                (data.projects.find((project) => project.id === item.projectId)?.name ?? 'Unassigned') +
                ' · ' +
                new Date(item.savedAt).toLocaleDateString()
              }
              selected={selected === item.id}
              onClick={() => select(item.id)}
            />
          ))}
          {!memories.length && <Empty>{q ? 'No matching notes.' : 'No project notes saved yet.'}</Empty>}
        </section>
        {memory || selected === 'new' ? (
          <MemoryEditor
            key={memory?.id ?? 'new'}
            data={data}
            memory={memory}
            run={run}
            pending={pending}
            guard={guard}
            close={() => select(null)}
          />
        ) : (
          <section className="panel blank-panel">
            <BookOpen size={32} />
            <Empty>Save the decisions, files changed, and next steps you want other sessions to remember.</Empty>
          </section>
        )}
      </div>
    </>
  )
}

function MemoryEditor({
  data,
  memory,
  run,
  pending,
  guard,
  close,
}: {
  data: Snapshot
  memory?: ProjectMemory
  run: Run
  pending: boolean
  guard: EditorProps['guard']
  close: () => void
}) {
  const seed = {
    projectId: memory?.projectId ?? '',
    title: memory?.title ?? '',
    summary: memory?.summary ?? '',
    decisions: memory?.decisions ?? '',
    changedFiles: memory?.changedFiles ?? '',
    nextSteps: memory?.nextSteps ?? '',
  }
  const [form, setForm] = useState(seed)
  const dirty = Object.keys(seed).some((key) => seed[key as keyof typeof seed] !== form[key as keyof typeof form])
  useDraftGuard(dirty, guard)
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (
      await run(
        () => api.saveMemory({ ...form, projectId: form.projectId || null, id: memory?.id }),
        'Project memory saved.',
        true,
      )
    ) {
      guard(() => null)
      close()
    }
  }
  return (
    <form className="panel editor" data-unsaved={dirty} onSubmit={save}>
      <div className="section-heading">
        <h2>{memory?.title || 'Save project memory'}</h2>
      </div>
      <div className="policy-callout">
        <strong>Write a short summary yourself</strong>
        <span>
          Studio does not read or save your Codex chat transcript. Don’t include passwords, API keys, or other
          secrets.
        </span>
      </div>
      <Field name="Project">
        <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
          <OptionProjects projects={data.projects} />
        </select>
      </Field>
      <Field name="Note title">
        <input
          required
          maxLength={160}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="For example, Inventory migration plan"
        />
      </Field>
      <Field name="What should the next session know?">
        <textarea
          required
          rows={4}
          maxLength={6000}
          value={form.summary}
          onChange={(e) => setForm({ ...form, summary: e.target.value })}
          placeholder="Summarize the goal and current state in your own words."
        />
      </Field>
      <Field name="Important decisions">
        <textarea
          rows={2}
          maxLength={4000}
          value={form.decisions}
          onChange={(e) => setForm({ ...form, decisions: e.target.value })}
        />
      </Field>
      <Field name="Files changed">
        <textarea
          rows={2}
          maxLength={4000}
          value={form.changedFiles}
          onChange={(e) => setForm({ ...form, changedFiles: e.target.value })}
        />
      </Field>
      <Field name="Next steps">
        <textarea
          rows={2}
          maxLength={4000}
          value={form.nextSteps}
          onChange={(e) => setForm({ ...form, nextSteps: e.target.value })}
        />
      </Field>
      <div className="form-footer">
        {memory && (
          <button
            type="button"
            className="danger"
            disabled={pending}
            onClick={async () => {
              if (
                allowDelete(memory.title) &&
                (await run(() => api.remove('memory', memory.id), 'Project memory removed.', true))
              )
                close()
            }}
          >
            Remove note
          </button>
        )}
        <button type="button" disabled={pending} onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={pending || !dirty}>
          Save note
        </button>
      </div>
    </form>
  )
}
