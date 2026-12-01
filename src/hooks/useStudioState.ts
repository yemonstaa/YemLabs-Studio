import { useEffect, useState } from 'react'
import type { Snapshot, TerminalSession } from '../contracts'
import { defaults } from '../workflows'

import { api, DraftSeed, LaunchSeed, Page, Run } from '../components/shared'
const blank: Snapshot = {
  agents: [],
  projects: [],
  skills: [],
  findings: [],
  memories: [],
  routes: defaults,
  dataPath: '',
  projectsRoot: '',
}

export function useStudioState() {
  const [data, setData] = useState<Snapshot>(blank)
  const [loaded, setLoaded] = useState(false)
  const [page, setPage] = useState<Page>('Overview')
  const [selected, setSelected] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const [pending, setPending] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [draftReview, setDraftReview] = useState<DraftSeed | null>(null)
  const [guard, setGuard] = useState<(() => boolean) | null>(null)
  const [launchSeed, setLaunchSeed] = useState<LaunchSeed>({})
  const [terminals, setTerminals] = useState<TerminalSession[]>([])
  const [terminalId, setTerminalId] = useState<string | null>(null)
  const read = async () => {
    setData(await api.snapshot())
    setLoaded(true)
  }
  useEffect(() => {
    void read().catch((error: Error) => setNotice({ text: error.message, error: true }))
  }, [])
  useEffect(
    () =>
      api.onTerminalEvent((event) => {
        if ('exitCode' in event && event.projectBuild) void api.snapshot().then(setData, () => {})
      }),
    [],
  )
  useEffect(() => {
    if (!notice || notice.error) return
    const id = setTimeout(() => setNotice(null), 6500)
    return () => clearTimeout(id)
  }, [notice])
  const run: Run = async (action, success, refresh = false) => {
    setPending(true)
    setNotice(null)
    try {
      await action()
      if (refresh) await read()
      if (success) setNotice({ text: success, error: false })
      return true
    } catch (error) {
      setNotice({
        text: (error as Error).message.replace(/^Error invoking remote method '[^']+': Error: /, ''),
        error: true,
      })
      return false
    } finally {
      setPending(false)
    }
  }
  return {
    data,
    setData,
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
  }
}
