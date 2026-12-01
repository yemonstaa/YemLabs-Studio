import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  Clipboard,
  GitBranch,
  LibraryBig,
  Plus,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react'
import { useState } from 'react'
import type { Finding, Snapshot, Workflow } from '../contracts'
import { taskTypes } from '../contracts'
import {
  bridge,
  cacheMatch,
  geminiPrompt,
  handoff,
  projectMemoryInstructions,
  providers,
  recommend,
} from '../workflows'

import {
  allowDelete,
  api,
  ContextPreview,
  DraftSeed,
  EditorProps,
  Empty,
  Field,
  Go,
  Heading,
  Launch,
  ListItem,
  OptionProjects,
  Run,
  SearchBox,
  useDraftGuard,
} from './shared'
export function ModelHub({
  data,
  launch,
  run,
  pending,
  saveReply,
}: {
  data: Snapshot
  launch: Launch
  run: Run
  pending: boolean
  saveReply: (query: string, project: string) => void
}) {
  const [provider, setProvider] = useState<'gpt' | 'gemini'>('gpt')
  const [projectId, setProjectId] = useState('')
  const [task, setTask] = useState('')
  const [includeMemory, setIncludeMemory] = useState(true)
  const project = data.projects.find((item) => item.id === projectId)
  const memories = data.memories.filter((item) => item.projectId === projectId).slice(0, 3)
  const context = projectMemoryInstructions(memories, project?.brief)
  const prompt = geminiPrompt(
    task,
    project?.name,
    includeMemory ? memories : [],
    includeMemory ? project?.brief : undefined,
  )
  const start = () => {
    if (!task.trim() || pending) return
    if (provider === 'gpt') {
      launch(undefined, projectId || undefined, projectId ? 'project' : 'chat', task.trim(), true, includeMemory)
      return
    }
    void run(async () => {
      await api.copy(prompt)
      await api.open('gemini')
    }, 'Prompt copied. Paste it into Gemini to continue.')
  }
  return (
    <>
      <Heading title="Model hub">
        Choose GPT or Gemini, prepare one prompt, and continue with your existing account.
      </Heading>
      <div className="callout policy-callout">
        <ShieldCheck size={21} />
        <div>
          <strong>No API keys or extra API charges</strong>
          <span>
            GPT uses your Codex sign-in. Gemini opens your Gemini app. Each service applies its own plan limits and
            model choices.
          </span>
        </div>
      </div>
      <section className="panel model-hub-panel">
        <div className="model-choice-grid" role="group" aria-label="Choose a provider">
          <button
            type="button"
            className={'model-choice' + (provider === 'gpt' ? ' selected' : '')}
            aria-pressed={provider === 'gpt'}
            onClick={() => setProvider('gpt')}
          >
            <span className="row-mark">
              <Terminal size={18} />
            </span>
            <span>
              <strong>GPT</strong>
              <small>OpenAI Codex · existing ChatGPT sign-in</small>
            </span>
            <span className="tag">Account</span>
          </button>
          <button
            type="button"
            className={'model-choice' + (provider === 'gemini' ? ' selected' : '')}
            aria-pressed={provider === 'gemini'}
            onClick={() => setProvider('gemini')}
          >
            <span className="row-mark">
              <Sparkles size={18} />
            </span>
            <span>
              <strong>Gemini</strong>
              <small>Google Gemini · manual browser handoff</small>
            </span>
            <span className="tag">Account</span>
          </button>
        </div>
        <div className="fields-two model-fields">
          <Field name="Project">
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <OptionProjects projects={data.projects} />
            </select>
          </Field>
          <div className="model-hub-note">
            <strong>{provider === 'gpt' ? 'GPT runs in Studio’s terminal' : 'Gemini runs in your browser'}</strong>
            <span>
              {provider === 'gpt'
                ? 'Studio copies your prompt when you open Codex. Paste and send it there.'
                : 'Studio copies a brief and opens Gemini. Review, paste, and send it there.'}
            </span>
          </div>
        </div>
        {project && context && (
          <section className="memory-preview">
            <label className="memory-toggle">
              <input
                type="checkbox"
                checked={includeMemory}
                onChange={(e) => setIncludeMemory(e.target.checked)}
              />
              <span>
                <strong>Include project memory</strong>
                <small>Project brief and up to three recent notes</small>
              </span>
            </label>
            {includeMemory && provider === 'gpt' && (
              <ContextPreview title="Preview Codex project context" value={context} />
            )}
          </section>
        )}
        <Field name="What do you want help with?">
          <textarea
            rows={6}
            maxLength={6000}
            value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder={
              provider === 'gpt'
                ? 'Ask GPT to explain, plan, or work on your project.'
                : 'Ask Gemini to research, explain, or review something.'
            }
          />
        </Field>
        {provider === 'gemini' && task.trim() && (
          <ContextPreview title="Preview the Gemini prompt" value={prompt} />
        )}
        <div className="form-footer">
          {provider === 'gemini' && (
            <button disabled={pending} onClick={() => saveReply(task.trim(), projectId)}>
              Save Gemini reply
            </button>
          )}
          <button className="primary" disabled={pending || !task.trim()} onClick={start}>
            {provider === 'gpt' ? (
              <>
                <Terminal size={16} /> Continue with GPT
              </>
            ) : (
              <>
                <ArrowUpRight size={16} /> Copy prompt and open Gemini
              </>
            )}
          </button>
        </div>
      </section>
    </>
  )
}

export function Research({
  data,
  selected,
  select,
  run,
  pending,
  copy,
  guard,
  initial,
  launch,
}: EditorProps & { copy: (text: string) => Promise<boolean>; initial: DraftSeed | null; launch: Launch }) {
  const [q, setQ] = useState('')
  const shown = data.findings.filter((f) =>
    [f.title, f.query, f.body, f.sources, f.provider].some((text) =>
      text.toLowerCase().includes(q.trim().toLowerCase()),
    ),
  )
  const finding = data.findings.find((item) => item.id === selected)
  const choose = select
  return (
    <>
      <Heading
        title="Research library"
        action={
          <button className="primary" onClick={() => choose('new')}>
            <Plus size={16} /> New handoff
          </button>
        }
      >
        Save research and independent reviews, then reuse them in your next session.
      </Heading>
      <div className="split">
        <section className="panel picker">
          <SearchBox value={q} set={setQ} label="Search findings" />
          {shown.map((item) => (
            <ListItem
              key={item.id}
              title={item.title}
              detail={(item.kind === 'review' ? 'Review · ' : 'Research · ') + item.provider}
              selected={selected === item.id}
              onClick={() => choose(item.id)}
            />
          ))}
          {!shown.length && <Empty>{q ? 'No matching findings.' : 'No findings saved yet.'}</Empty>}
        </section>
        {finding || selected === 'new' ? (
          <FindingEditor
            key={finding?.id ?? 'new'}
            data={data}
            finding={finding}
            initial={initial}
            run={run}
            pending={pending}
            copy={copy}
            guard={guard}
            launch={launch}
            close={() => select(null)}
          />
        ) : (
          <section className="panel blank-panel">
            <LibraryBig size={32} />
            <Empty>Start a handoff or select saved research to copy its context.</Empty>
          </section>
        )}
      </div>
    </>
  )
}

function FindingEditor({
  data,
  finding,
  initial,
  run,
  pending,
  copy,
  close,
  guard,
  launch,
}: {
  data: Snapshot
  finding?: Finding
  initial: DraftSeed | null
  run: Run
  pending: boolean
  copy: (text: string) => Promise<boolean>
  close: () => void
  guard: EditorProps['guard']
  launch: Launch
}) {
  const seed = {
    title: finding?.title ?? '',
    query: finding?.query ?? initial?.query ?? '',
    body: finding?.body ?? '',
    sources: finding?.sources ?? '',
    provider: finding?.provider ?? providers[initial?.provider ?? 'gemini'].label,
    kind: finding?.kind ?? initial?.kind ?? 'research',
    projectId: finding?.projectId ?? initial?.project ?? '',
  }
  const [form, set] = useState(seed)
  const [material, setMaterial] = useState('')
  const [briefExcerpt, setBriefExcerpt] = useState('')
  const [author, setAuthor] = useState<'codex' | 'gemini'>(initial?.author ?? 'codex')
  const dirty =
    Object.keys(seed).some((key) => seed[key as keyof typeof seed] !== form[key as keyof typeof seed]) ||
    !!material ||
    !!briefExcerpt
  useDraftGuard(dirty, guard)
  const cached = form.kind === 'research' && cacheMatch(data.findings, form.query, form.projectId || null)
  const project = data.projects.find((item) => item.id === form.projectId)
  return (
    <form
      className="panel editor"
      data-unsaved={dirty}
      onSubmit={async (event) => {
        event.preventDefault()
        const excerpt = initial?.saveReply && project ? briefExcerpt.trim() : ''
        if (
          await run(
            () =>
              api.saveFinding({
                ...form,
                projectId: form.projectId || null,
                id: finding?.id,
                briefExcerpt: excerpt,
              }),
            excerpt ? 'Finding saved and project brief updated.' : 'Finding saved.',
            true,
          )
        ) {
          setMaterial('')
          if (!finding) close()
        }
      }}
    >
      <div className="section-heading">
        <h2>{finding ? finding.title : initial?.saveReply ? 'Save Gemini reply' : 'Prepare a handoff'}</h2>
        {finding && (
          <button type="button" onClick={() => void copy(bridge(finding))}>
            <Clipboard size={16} /> Copy context
          </button>
        )}
      </div>
      <div className="fields-two">
        <Field name="Workflow">
          <select
            value={form.kind}
            onChange={(e) => {
              const kind = e.target.value as Finding['kind']
              set({
                ...form,
                kind,
                provider:
                  kind === 'review' && !finding
                    ? providers[author === 'codex' ? 'gemini' : 'codex'].label
                    : form.provider,
              })
            }}
          >
            <option value="research">Research</option>
            <option value="review">Independent review</option>
          </select>
        </Field>
        <Field name="Project">
          <select value={form.projectId} onChange={(e) => set({ ...form, projectId: e.target.value })}>
            <OptionProjects projects={data.projects} />
          </select>
        </Field>
      </div>
      <Field name="Task or research question">
        <textarea
          required
          rows={3}
          maxLength={16000}
          value={form.query}
          onChange={(e) => set({ ...form, query: e.target.value })}
          placeholder="What should the provider investigate?"
        />
      </Field>
      {cached && cached.id !== finding?.id && (
        <div className="callout">
          <LibraryBig size={17} />
          <span>Saved match · {cached.title}</span>
          <button type="button" onClick={() => void copy(bridge(cached))}>
            Copy cached context
          </button>
        </div>
      )}
      {!finding && !initial?.saveReply && (
        <>
          {form.kind === 'review' && (
            <Field name="Implementation provider">
              <select
                value={author}
                onChange={(e) => {
                  const provider = e.target.value as typeof author
                  setAuthor(provider)
                  set({ ...form, provider: providers[provider === 'codex' ? 'gemini' : 'codex'].label })
                }}
              >
                <option value="codex">OpenAI Codex</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </Field>
          )}
          <Field name="Shareable context or implementation excerpt">
            <textarea
              rows={4}
              maxLength={250000}
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              placeholder="Paste the background, code excerpt, or test output you choose to share."
            />
          </Field>
          <div className="handoff-actions">
            <button
              type="button"
              disabled={!form.query.trim()}
              onClick={() => void copy(handoff(form.kind, form.query, material, project?.name))}
            >
              <Clipboard size={16} /> Copy handoff brief
            </button>
            {form.provider === providers.codex.label && (
              <button type="button" onClick={() => launch(undefined, form.projectId || undefined)}>
                <ArrowUpRight size={16} /> Launch Codex
              </button>
            )}
            {form.provider === providers.gemini.label && (
              <button type="button" onClick={() => void run(() => api.open('gemini'))}>
                <ArrowUpRight size={16} /> Open Gemini
              </button>
            )}
          </div>
          <p className="description">
            Paste the brief into the selected provider, then bring the response back here.
          </p>
        </>
      )}
      <div className="fields-two">
        <Field name="Finding title">
          <input
            required
            maxLength={160}
            value={form.title}
            onChange={(e) => set({ ...form, title: e.target.value })}
          />
        </Field>
        <Field name="Result provider">
          <select
            disabled={!finding && form.kind === 'review'}
            value={form.provider}
            onChange={(e) => set({ ...form, provider: e.target.value })}
          >
            {[
              ...new Set([providers.gemini.label, providers.codex.label, providers.local.label, form.provider]),
            ].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field name="Findings">
        <textarea
          required
          rows={6}
          maxLength={250000}
          value={form.body}
          onChange={(e) => set({ ...form, body: e.target.value })}
          placeholder="Paste findings, review notes, or decisions."
        />
      </Field>
      <Field name="Source links or references">
        <textarea
          rows={2}
          maxLength={24000}
          value={form.sources}
          onChange={(e) => set({ ...form, sources: e.target.value })}
        />
      </Field>
      {initial?.saveReply && project && (
        <Field name="Add to project brief (optional)">
          <textarea
            rows={3}
            maxLength={1000}
            value={briefExcerpt}
            onChange={(e) => setBriefExcerpt(e.target.value)}
            placeholder="Summarize the takeaway you want the next agent to use. Include a source link if it matters."
          />
        </Field>
      )}
      <div className="form-footer">
        {finding && (
          <button
            type="button"
            className="danger"
            disabled={pending}
            onClick={async () => {
              if (
                allowDelete(finding.title) &&
                (await run(() => api.remove('finding', finding.id), 'Finding removed.', true))
              )
                close()
            }}
          >
            Remove finding
          </button>
        )}
        <button className="primary" disabled={pending || !dirty}>
          Save finding
        </button>
      </div>
    </form>
  )
}

export function Router({
  data,
  run,
  pending,
  go,
  launch,
  prepare,
}: {
  data: Snapshot
  run: Run
  pending: boolean
  go: Go
  launch: Launch
  prepare: (value: DraftSeed) => void
}) {
  const [kind, setKind] = useState<(typeof taskTypes)[number]>('Research')
  const [routes, setRoutes] = useState(data.routes)
  const [query, setQuery] = useState('')
  const [project, setProject] = useState('')
  const [limited, setLimited] = useState<Workflow | ''>('')
  const [author, setAuthor] = useState<'codex' | 'gemini'>('codex')
  const cached = cacheMatch(data.findings, query, project || null)
  const order = recommend(kind, data.routes, !!cached, limited || null, author)
  const changed = taskTypes.some((task) => data.routes[task] !== routes[task])
  return (
    <>
      <Heading title="Task router">Choose a workflow by task, availability, and saved research.</Heading>
      <div className="router-grid">
        <section className="panel editor">
          <div className="section-heading">
            <h2>Route a task</h2>
            <GitBranch size={19} />
          </div>
          <div className="fields-two">
            <Field name="Task type">
              <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                {taskTypes.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </Field>
            <Field name="Project">
              <select value={project} onChange={(e) => setProject(e.target.value)}>
                <OptionProjects projects={data.projects} />
              </select>
            </Field>
          </div>
          <Field name="Task or research question">
            <textarea
              rows={4}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Describe the work or enter a previous research question."
            />
          </Field>
          {kind === 'Independent review' && (
            <Field name="Implementation provider">
              <select value={author} onChange={(e) => setAuthor(e.target.value as typeof author)}>
                <option value="codex">OpenAI Codex</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </Field>
          )}
          <Field name="Provider unavailable or at its limit">
            <select value={limited} onChange={(e) => setLimited(e.target.value as typeof limited)}>
              <option value="">None</option>
              <option value="codex">OpenAI Codex</option>
              <option value="gemini">Google Gemini</option>
            </select>
          </Field>
          <div className="recommendations" aria-live="polite">
            {order.map((key, i) => (
              <div className="recommendation" key={key}>
                <div>
                  <small>{i === 0 ? 'Recommended' : 'Fallback'}</small>
                  <strong>{providers[key].label}</strong>
                  <span>
                    {key === 'local' && kind === 'Independent review'
                      ? 'Browse prior findings while a second provider is unavailable.'
                      : key === 'local' && cached
                        ? 'Saved match · ' + cached.title
                        : providers[key].mode}
                  </span>
                </div>
                <div className="actions">
                  {key === 'local' ? (
                    <button onClick={() => go('Research library', cached?.id)}>
                      Open library <ArrowRight size={15} />
                    </button>
                  ) : key === 'codex' && !['Research', 'Architecture', 'Independent review'].includes(kind) ? (
                    <button onClick={() => launch(undefined, project || undefined, 'project', query.trim(), true)}>
                      Launch <ArrowUpRight size={15} />
                    </button>
                  ) : (
                    <button
                      onClick={() =>
                        prepare({
                          query,
                          project,
                          provider: key,
                          author,
                          kind: kind === 'Independent review' ? 'review' : 'research',
                        })
                      }
                    >
                      Prepare handoff <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
        <form
          className="panel editor"
          onSubmit={(e) => {
            e.preventDefault()
            void run(() => api.saveRoutes(routes), 'Routing preferences saved.', true)
          }}
        >
          <div className="section-heading">
            <h2>Routing preferences</h2>
            <ArrowDownUp size={19} />
          </div>
          {taskTypes.map((name) => (
            <Field key={name} name={name}>
              <select
                value={routes[name]}
                onChange={(e) => setRoutes({ ...routes, [name]: e.target.value as Workflow })}
              >
                <option value="codex">OpenAI Codex</option>
                <option value="gemini">Google Gemini</option>
                <option value="local">Local library</option>
              </select>
            </Field>
          ))}
          <div className="form-footer">
            <button className="primary" disabled={pending || !changed}>
              Save preferences
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
