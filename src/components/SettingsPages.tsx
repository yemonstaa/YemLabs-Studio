import { Activity, ArrowDownToLine, ArrowUpRight, ShieldCheck, Sparkles, Terminal } from 'lucide-react'
import { useState } from 'react'
import type { BackupPreview, Usage } from '../contracts'

import { api, Empty, Heading, Run } from './shared'
export function BackupPage({ run, pending }: { run: Run; pending: boolean }) {
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [recovery, setRecovery] = useState<string | null>(null)
  return (
    <>
      <Heading title="Backup & Restore">Save your Studio data to a ZIP you can keep on another drive.</Heading>
      <div className="router-grid backup-grid">
        <section className="panel editor">
          <div className="section-heading">
            <h2>Create backup</h2>
            <ArrowDownToLine size={19} />
          </div>
          <p className="description">
            Includes agents, skill copies, research, project briefs and notes, project registrations, and routing
            settings. Back up your code and Minecraft files separately.
          </p>
          <div className="actions">
            <button
              className="primary"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  const path = await api.createBackup()
                  if (path) setSaved(path)
                })
              }
            >
              Create backup
            </button>
          </div>
          {saved && (
            <p className="backup-path" role="status">
              Backup saved to <strong>{saved}</strong>
            </p>
          )}
        </section>
        <section className="panel editor">
          <div className="section-heading">
            <h2>Restore backup</h2>
            <ShieldCheck size={19} />
          </div>
          <p className="description">
            Preview a Studio backup ZIP before replacing the data on this device. Studio saves a recovery copy
            first.
          </p>
          <div className="actions">
            <button disabled={pending} onClick={() => void run(async () => setPreview(await api.previewBackup()))}>
              Choose backup ZIP
            </button>
          </div>
          {recovery && (
            <p className="backup-path" role="status">
              Restored. Previous Studio data was saved to <strong>{recovery}</strong>
            </p>
          )}
        </section>
      </div>
      {preview && (
        <dialog
          className="modal"
          ref={(node) => {
            if (node && !node.open) node.showModal()
          }}
          aria-labelledby="restore-heading"
          onCancel={(e) => {
            e.preventDefault()
            if (!pending) setPreview(null)
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                await run(
                  async () => setRecovery(await api.restoreBackup(preview.token)),
                  'Studio data restored.',
                  true,
                )
              )
                setPreview(null)
            }}
          >
            <div className="section-heading">
              <h2 id="restore-heading">Review backup</h2>
            </div>
            <p className="backup-path">
              <strong>{preview.name}</strong>
              <br />
              {new Date(preview.createdAt).toLocaleString()}
            </p>
            <dl className="backup-counts">
              {(
                [
                  ['Agents', 'agents'],
                  ['Projects', 'projects'],
                  ['Skills', 'skills'],
                  ['Research findings', 'findings'],
                  ['Project notes', 'memories'],
                ] as const
              ).map(([label, key]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{preview.counts[key]}</dd>
                </div>
              ))}
            </dl>
            <p className="description">
              Restoring replaces your current Studio data. A recovery ZIP will be saved automatically. Project
              files stay where they are.
            </p>
            <div className="form-footer">
              <button type="button" disabled={pending} onClick={() => setPreview(null)}>
                Cancel
              </button>
              <button className="danger" disabled={pending}>
                Restore Studio data
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  )
}

export function ProviderPage({ run, pending }: { run: Run; pending: boolean }) {
  const [usage, setUsage] = useState<Usage | null>(null)
  const [updated, setUpdated] = useState('')
  return (
    <>
      <Heading title="Providers">Manage your local Codex connection and manual Gemini access.</Heading>
      <div className="callout policy-callout">
        <ShieldCheck size={21} />
        <div>
          <strong>Zero additional cost</strong>
          <span>
            Studio uses your existing ChatGPT sign-in and manual browser workflows. Paid API requests are blocked.
          </span>
        </div>
      </div>
      <div className="router-grid provider-grid">
        <section className="panel editor">
          <div className="section-heading">
            <h2>
              <Terminal size={20} /> OpenAI Codex
            </h2>
            <span className="tag">Local CLI</span>
          </div>
          <p className="description">Fetch account limits through the official Codex App Server.</p>
          {usage ? (
            <div className="usage-list">
              <p className="description">
                Plan {usage.plan} · Refreshed {updated}
              </p>
              {usage.windows.map((item, i) => (
                <div className="quota" key={item.label + i}>
                  <div>
                    <strong>{item.label}</strong>
                    <span>{item.used}% used</span>
                  </div>
                  <progress value={Math.max(0, Math.min(100, item.used))} max={100} aria-label={item.label} />
                  <small>
                    {item.minutes ? item.minutes + ' minute window' : 'Quota window'}
                    {item.resets ? ' · Resets ' + new Date(item.resets * 1000).toLocaleString() : ''}
                  </small>
                </div>
              ))}
              {!usage.windows.length && <Empty>Codex returned no quota windows for this account.</Empty>}
            </div>
          ) : (
            <Empty>Refresh to read your current limits.</Empty>
          )}
          <div className="actions">
            <button
              className="primary"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  setUsage(await api.usage())
                  setUpdated(new Date().toLocaleTimeString())
                })
              }
            >
              <Activity size={16} /> Refresh Codex usage
            </button>
            <button onClick={() => void run(() => api.open('codex-usage'))}>
              Official dashboard <ArrowUpRight size={15} />
            </button>
          </div>
        </section>
        <section className="panel editor">
          <div className="section-heading">
            <h2>
              <Sparkles size={20} /> Google Gemini
            </h2>
            <span className="tag">Manual</span>
          </div>
          <p className="description">
            Your Gemini app plan shows its own limits. Google AI Studio reports separate API project usage.
          </p>
          <div className="actions">
            <button onClick={() => void run(() => api.open('gemini'))}>
              Open Gemini <ArrowUpRight size={15} />
            </button>
            <button onClick={() => void run(() => api.open('gemini-limits'))}>
              Gemini app limits <ArrowUpRight size={15} />
            </button>
            <button onClick={() => void run(() => api.open('gemini-api-usage'))}>
              AI Studio usage <ArrowUpRight size={15} />
            </button>
          </div>
        </section>
      </div>
    </>
  )
}
