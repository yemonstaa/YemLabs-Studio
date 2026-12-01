import {
  BookOpen,
  Boxes,
  ChevronRight,
  Folder,
  GitBranch,
  LayoutGrid,
  LibraryBig,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  SquareTerminal,
  Terminal,
} from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import { cloneElement, useEffect, useId } from 'react'
import type { LaunchMode, Project, ReasoningPolicy, Snapshot, Workflow } from '../contracts'
import { reasoningPolicies } from '../contracts'

export const api = window.studio
export const nav = [
  { label: 'Overview', icon: LayoutGrid },
  { label: 'Model hub', icon: Sparkles },
  { label: 'Agents', icon: Terminal },
  { label: 'Projects', icon: Folder },
  { label: 'Skills', icon: Boxes },
  { label: 'Terminal', icon: SquareTerminal },
  { label: 'Research library', icon: LibraryBig },
  { label: 'Task router', icon: GitBranch },
  { label: 'Project memory', icon: BookOpen },
  { label: 'Providers', icon: Radio },
  { label: 'Backup & Restore', icon: ShieldCheck },
  { label: 'Workbench', icon: SquareTerminal },
] as const
export type Page = (typeof nav)[number]['label']
export type Run = (action: () => Promise<unknown>, success?: string, refresh?: boolean) => Promise<boolean>
export function Heading({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </section>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
export function Field({
  name,
  children,
}: {
  name: string
  children: ReactElement<{ 'aria-labelledby'?: string }>
}) {
  const id = useId()
  return (
    <label className="field">
      <span id={id}>{name}</span>
      {cloneElement(children, { 'aria-labelledby': id })}
    </label>
  )
}
export function OptionProjects({ projects }: { projects: Project[] }) {
  return (
    <>
      <option value="">No project</option>
      {projects.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </>
  )
}
export function SearchBox({ value, set, label }: { value: string; set: (value: string) => void; label: string }) {
  return (
    <label className="search">
      <Search size={17} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </label>
  )
}
export function ListItem({
  title,
  detail,
  selected,
  onClick,
}: {
  title: string
  detail?: string
  selected: boolean
  onClick: () => void
}) {
  return (
    <button className={'list-item' + (selected ? ' selected' : '')} onClick={onClick} aria-pressed={selected}>
      <span>
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <ChevronRight size={15} />
    </button>
  )
}

export type Go = (page: Page, id?: string | null) => void
export type Launch = (
  agent?: string,
  project?: string,
  mode?: LaunchMode,
  task?: string,
  copyTaskOnLaunch?: boolean,
  includeProjectMemory?: boolean,
  resume?: boolean,
) => void
export type LaunchSeed = {
  agent?: string
  project?: string
  mode?: LaunchMode
  task?: string
  copyTaskOnLaunch?: boolean
  includeProjectMemory?: boolean
  resume?: boolean
}
export type Import = (mode: 'defaults' | 'file') => Promise<void>

export type EditorProps = {
  data: Snapshot
  selected: string | null
  select: (value: string | null) => void
  run: Run
  pending: boolean
  guard: (value: () => (() => boolean) | null) => void
}

export function useDraftGuard(dirty: boolean, set: EditorProps['guard']) {
  useEffect(() => {
    if (!dirty) return
    const confirm = () => window.confirm('Discard your unsaved changes?')
    set(() => confirm)
    return () => set(() => null)
  }, [dirty, set])
}
export function allowDelete(name: string) {
  return window.confirm('Remove ' + name + ' from Studio?')
}

export type DraftSeed = {
  query: string
  project: string
  provider: Workflow
  kind: 'research' | 'review'
  author?: 'codex' | 'gemini'
  saveReply?: boolean
}

export const reasoningLabels: Record<ReasoningPolicy, string> = {
  auto: 'Auto Adjust',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  default: 'Use Codex default',
}

export const reasoningOptions = reasoningPolicies.map((policy) => (
  <option key={policy} value={policy}>
    {reasoningLabels[policy]}
  </option>
))

export function ContextPreview({
  title,
  value,
  initiallyOpen,
}: {
  title: string
  value: string
  initiallyOpen?: boolean
}) {
  return (
    <details className="context-preview" open={initiallyOpen}>
      <summary>{title}</summary>
      <pre className="markdown">{value}</pre>
    </details>
  )
}
