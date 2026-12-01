import { Clipboard, Terminal, X } from 'lucide-react'
import { useState } from 'react'
import type { LaunchMode, ReasoningPolicy, Snapshot, TerminalSession } from '../contracts'
import { projectMemoryInstructions, relevantResearch, researchLibraryInstructions } from '../workflows'

import { estimateEffort } from '../effort'

import { api, ContextPreview, Field, LaunchSeed, reasoningLabels, reasoningOptions, Run } from './shared'
export function LaunchDialog({
  data,
  seed,
  close,
  addTerminal,
  run,
  pending,
}: {
  data: Snapshot
  seed: LaunchSeed
  close: () => void
  addTerminal: (session: TerminalSession) => void
  run: Run
  pending: boolean
}) {
  const [project, setProject] = useState(seed.project ?? '')
  const [agent, setAgent] = useState(
    seed.agent ?? data.projects.find((item) => item.id === seed.project)?.agentId ?? '',
  )
  const [mode, setMode] = useState<LaunchMode>(seed.mode ?? 'project')
  const [task, setTask] = useState(seed.task ?? '')
  const [includeProjectMemory, setIncludeProjectMemory] = useState(seed.includeProjectMemory ?? true)
  const [includeResearch, setIncludeResearch] = useState(true)
  const [useObscura, setUseObscura] = useState(false)
  const [allowLocalSites, setAllowLocalSites] = useState(false)
  const [override, setOverride] = useState<ReasoningPolicy | ''>('')
  const selectedProject = data.projects.find((item) => item.id === project)
  const profile =
    mode === 'project' ? data.agents.find((item) => item.id === (agent || selectedProject?.agentId)) : undefined
  const defaultPolicy = profile?.reasoning ?? 'auto'
  const policy = override || defaultPolicy
  const estimate = estimateEffort(task, mode)
  const effort = policy === 'auto' ? estimate.effort : policy === 'default' ? null : policy
  const defaultLabel = profile
    ? `${profile.name} default · ${reasoningLabels[defaultPolicy]}`
    : 'Studio default · Auto Adjust'
  const projectMemories = data.memories.filter((item) => item.projectId === project).slice(0, 3)
  const projectContext = projectMemoryInstructions(
    projectMemories,
    data.projects.find((item) => item.id === project)?.brief,
  )
  const researchQuery = [task, selectedProject?.name, selectedProject?.brief, profile?.name, profile?.role]
    .filter(Boolean)
    .join(' ')
  const matchedResearch =
    mode === 'project' && project ? relevantResearch(data.findings, project, researchQuery) : []
  const researchContext = researchLibraryInstructions(matchedResearch)
  const ready = mode === 'chat' || !!project || !!profile?.source
  return (
    <dialog
      className="modal"
      ref={(node) => {
        if (node && !node.open) node.showModal()
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) close()
      }}
      aria-labelledby="launch-heading"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          await run(async () => {
            const session = await api.launch({
              mode,
              agentId: mode === 'project' && agent ? agent : null,
              projectId: mode === 'project' && project ? project : null,
              effort,
              includeProjectMemory: mode === 'project' && !!project && includeProjectMemory,
              includeResearch: mode === 'project' && !!project && includeResearch,
              useObscura,
              allowLocalSites: useObscura && allowLocalSites,
              task: task.trim(),
            })
            close()
            addTerminal(session)
            if (seed.copyTaskOnLaunch && task.trim()) await api.copy(task.trim())
          })
        }}
      >
        <div className="section-heading">
          <h2 id="launch-heading">
            <Terminal size={20} /> Launch Codex
          </h2>
          <button
            aria-label="Close launcher"
            className="icon-only"
            disabled={pending}
            type="button"
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>
        <Field name="Session type">
          <select value={mode} onChange={(e) => setMode(e.target.value as LaunchMode)}>
            <option value="project">Project work</option>
            <option value="chat">General chat</option>
          </select>
        </Field>
        {mode === 'project' && (
          <div className="fields-two">
            <Field name="Project folder">
              <select
                value={project}
                onChange={(e) => {
                  const value = e.target.value
                  setProject(value)
                  if (value) setAgent(data.projects.find((item) => item.id === value)?.agentId ?? '')
                }}
              >
                <option value="">Use imported agent folder</option>
                {data.projects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="Agent">
              <select value={agent} onChange={(e) => setAgent(e.target.value)}>
                <option value="">Use project default</option>
                {data.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {!ready && <p className="description">Choose a project or an agent imported from disk.</p>}
        {mode === 'project' && project && (
          <section className="memory-preview">
            <label className="memory-toggle">
              <input
                type="checkbox"
                checked={includeResearch}
                onChange={(e) => setIncludeResearch(e.target.checked)}
              />
              <span>
                <strong>Find and include relevant research</strong>
                <small>Matches this project, agent, and task against saved library findings</small>
              </span>
            </label>
            {includeResearch &&
              (matchedResearch.length ? (
                <ContextPreview
                  title={`Preview ${matchedResearch.length} matching research ${matchedResearch.length === 1 ? 'finding' : 'findings'} sent to Codex`}
                  value={researchContext}
                />
              ) : (
                <p className="description">No relevant saved research matches this launch yet.</p>
              ))}
            {projectContext && (
              <>
                <label className="memory-toggle">
                  <input
                    type="checkbox"
                    checked={includeProjectMemory}
                    onChange={(e) => setIncludeProjectMemory(e.target.checked)}
                  />
                  <span>
                    <strong>Include project memory</strong>
                    <small>Project brief and up to three recent notes</small>
                  </span>
                </label>
                {includeProjectMemory && (
                  <ContextPreview
                    title="Preview Codex project context"
                    value={projectContext}
                    initiallyOpen={seed.resume}
                  />
                )}
              </>
            )}
          </section>
        )}
        <section className="memory-preview browser-options" aria-label="Optional browser tool">
          <label className="memory-toggle">
            <input
              type="checkbox"
              checked={useObscura}
              onChange={(e) => {
                setUseObscura(e.target.checked)
                if (!e.target.checked) setAllowLocalSites(false)
              }}
            />
            <span>
              <strong>Enable Obscura browser</strong>
              <small>
                Let Codex inspect public web pages and browser-rendered project previews. No search API is enabled.
              </small>
            </span>
          </label>
          {useObscura && (
            <label className="memory-toggle browser-local-toggle">
              <input
                type="checkbox"
                checked={allowLocalSites}
                onChange={(e) => setAllowLocalSites(e.target.checked)}
              />
              <span>
                <strong>Allow local preview addresses</strong>
                <small>
                  Lets Obscura reach localhost and other private network devices for this session. A page could
                  contact those addresses, so leave this off for public web research.
                </small>
              </span>
            </label>
          )}
        </section>
        <Field name="Task description (optional)">
          <textarea
            autoFocus
            rows={3}
            maxLength={6000}
            value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder={
              mode === 'chat'
                ? 'What would you like to talk about?'
                : 'For example, fix a label or plan a database migration.'
            }
          />
        </Field>
        <div className="launch-effort">
          <Field name="Reasoning">
            <select value={override} onChange={(e) => setOverride(e.target.value as typeof override)}>
              <option value="">{defaultLabel}</option>
              {reasoningOptions}
            </select>
          </Field>
          <div className="launch-estimate" aria-live="polite">
            <strong>{effort ? effort + ' reasoning' : 'Codex default'}</strong>
            <span>
              {policy === 'auto'
                ? estimate.reason
                : override
                  ? 'Your override applies to this session.'
                  : 'Using the selected agent’s saved preference.'}
            </span>
          </div>
        </div>
        <p className="description">
          Studio estimates effort on your device.{' '}
          {seed.copyTaskOnLaunch
            ? 'Your reviewed task is copied when the terminal opens; paste it into Codex to send.'
            : 'Paste or type your first message in the terminal when you’re ready.'}
        </p>
        <div className="form-footer launch-footer">
          <button
            className="launch-copy"
            type="button"
            disabled={pending || !task.trim()}
            onClick={() => void run(() => api.copy(task), 'Task copied.')}
          >
            <Clipboard size={15} /> Copy task
          </button>
          <button type="button" disabled={pending} onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={pending || !ready}>
            Open terminal <Terminal size={16} />
          </button>
        </div>
      </form>
    </dialog>
  )
}
