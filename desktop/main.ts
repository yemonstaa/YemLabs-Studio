import { Workbench } from './workbench.ts'
import { relative } from 'node:path'
import { filePath } from './workspace-files.ts'
import { WorkbenchPreferences } from './preferences.ts'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, session, shell } from 'electron'
import { homedir } from 'node:os'
import { join, dirname, basename, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { mkdirSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { channels } from '../src/contracts.ts'
import type { Agent, Project, Studio } from '../src/contracts.ts'
import { StudioStore } from './store.ts'
import { projectMemoryInstructions, relevantResearch, researchLibraryInstructions } from '../src/workflows.ts'
import { openProviderLink, providerAction } from './providers.ts'
import { shellCommand, Terminals } from './terminals.ts'
import { projectRemoval } from './project-removal.ts'
import { buildCommand, projectBuildTool } from './project-actions.ts'
import { backupGroups, readBackup, writeBackup } from './backup.ts'
import type { Backup } from './backup.ts'

app.setName('YemLabs Agent Studio')
app.setAppUserModelId('com.yemlabs.agentstudio')
const testData = !app.isPackaged && process.env.YEMLABS_TEST_DATA
const customData = testData || app.commandLine.getSwitchValue('user-data-dir')
if (customData && isAbsolute(customData)) app.setPath('userData', customData)
const home = testData && process.env.YEMLABS_TEST_HOME ? process.env.YEMLABS_TEST_HOME : homedir()
const projectsRoot = app.isPackaged
  ? join(dirname(dirname(process.execPath)), 'Projects')
  : join(home, 'YemLabs', 'Projects')

const page = join(__dirname, '..', 'ui', 'index.html')
const pageUrl = pathToFileURL(page).href
let window: BrowserWindow
let bench: Workbench
let prefs: WorkbenchPreferences
let store: StudioStore
let removingProject = false
let dataRevision = 0
let pendingBackup: { token: string; backup: Backup } | undefined
const backupFilter = [{ name: 'Studio backup ZIP', extensions: ['zip'] }]
const backupName = () => 'YemLabs-Studio-Backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.zip'
const terminals = new Terminals((event) => {
  if (window && !window.isDestroyed()) window.webContents.send(channels.onTerminalEvent, event)
})

function openWindow() {
  window = new BrowserWindow({
    width: 1400, height: 930, minWidth: 860, minHeight: 640, show: false, backgroundColor: '#080b11',
    title: 'YemLabs Agent Studio', icon: join(__dirname, '..', '..', 'brand', 'yemlabs.ico'),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
      nodeIntegration: false, devTools: !app.isPackaged }
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('render-process-gone', () => terminals.closeAll())

  window.once('ready-to-show', () => window.show())
  void window.loadFile(page)
}

function handle<K extends Exclude<keyof Studio, 'onTerminalEvent'>>(key: K, action: (...args: Parameters<Studio[K]>) => unknown) {
  ipcMain.handle(channels[key], (event, ...args: Parameters<Studio[K]>) => {
    if (event.sender !== window.webContents || event.senderFrame?.url !== pageUrl ||
        event.senderFrame !== window.webContents.mainFrame) throw new Error('Invalid window.')
    return action(...args)
  })
}

function planRemoval(id: string) {
  return projectRemoval(store.get<Project>('project', id), store.projects(), projectsRoot, [
    dirname(process.execPath), app.getPath('userData'), join(home, '.agents'), join(home, '.codex')
  ])
}

function register() {
  handle('preferences', () => prefs.value)
  handle('savePreferences', value => prefs.save(value))
  const projectById = (id:string) => store.get<Project>('project', id)
  handle('chooseContext', async id=>{
    const project=projectById(id)
    const result=await dialog.showOpenDialog(window,{title:'Attach project files',defaultPath:project.path,properties:['openFile','multiSelections']})
    return result.filePaths.map(p=>{const name=relative(project.path,p).replaceAll('\\','/');filePath(project.path,name);return name})
  })
  handle('workRun', request=>{
    if(removingProject) throw new Error('Wait for project removal.')
    const project=projectById(request.projectId)
    const agent=project.agentId?store.get<Agent>('agent',project.agentId):null
    const research=researchLibraryInstructions(relevantResearch(store.snapshot().findings,project.id,request.prompt))
    return bench.run(project,request,[agent?.instructions?.slice(0,6000),projectMemoryInstructions(store.projectMemories(project.id)),research].filter(Boolean).join('\n\n'))
  })
  handle('workState',id=>bench.state(id))
  handle('workActivity', id=>bench.activity(id))
  handle('workCancel', id=>bench.cancel(id))
  handle('checkpoints', id=>bench.history(projectById(id)).list())
  handle('workApply', (id,token,ids)=>bench.apply(projectById(id),token,ids))
  handle('restoreCheckpoint', (id,token)=>{
    const project=projectById(id)
    if(bench.busy(id)||terminals.usesDirectory(project.path)) throw new Error('Stop active runs and terminals before restoring files.')
    bench.history(project).restore(token)
  })
  handle('terminalContext', id=>terminals.context(id))
  handle('restartTerminal', id=>terminals.restart(id))
  handle('snapshot', () => ({ ...store.snapshot(), projectsRoot }))
  handle('createBackup', async () => {
    const result = await dialog.showSaveDialog(window, { title: 'Save Studio backup',
      defaultPath: join(app.getPath('documents'), backupName()), filters: backupFilter })
    if (result.canceled || !result.filePath) return null
    writeBackup(result.filePath, store.backupData())
    return result.filePath
  })
  handle('previewBackup', async () => {
    pendingBackup = undefined
    const result = await dialog.showOpenDialog(window, { title: 'Choose a Studio backup',
      properties: ['openFile'], filters: backupFilter })
    if (result.canceled) return null
    const path = result.filePaths[0]
    const backup = readBackup(path)
    const token = randomUUID()
    pendingBackup = { token, backup }
    const counts = Object.fromEntries(backupGroups.map(group => [group, backup.data[group].length])) as
      import('../src/contracts.ts').BackupPreview['counts']
    return { token, name: basename(path), createdAt: backup.createdAt, counts }
  })
  handle('restoreBackup', (token) => {
    if (!pendingBackup || token !== pendingBackup.token) throw new Error('Choose and preview the backup again.')
    if (bench.busy() || removingProject || terminals.hasSessions()) throw new Error('Close Studio terminal sessions before restoring a backup.')
    const folder = join(app.getPath('userData'), 'Recovery')
    mkdirSync(folder, { recursive: true })
    const recovery = join(folder, backupName())
    writeBackup(recovery, store.backupData())
    bench.close()
    store.restoreBackup(pendingBackup.backup.data)
    pendingBackup = undefined
    dataRevision++
    return recovery
  })
  handle('importDefaults', () => store.importDefaults(home))
  handle('importAgent', async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Import AGENTS.md', properties: ['openFile'],
      filters: [{ name: 'Markdown', extensions: ['md'] }] })
    if (result.canceled) return null
    const added = store.importAgent(result.filePaths[0])
    return { added: Number(added), skipped: Number(!added), issues: [] }
  })
  handle('pickFolder', async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Choose project folder', properties: ['openDirectory'] })
    return result.canceled ? null : result.filePaths[0]
  })
  handle('saveAgent', (input) => store.saveAgent(input))
  handle('saveProject', (input) => {
    if (removingProject) throw new Error('Wait for project removal to finish.')
    if(input.id && bench.busy(input.id))throw new Error('Finish the active run before editing this project.')
    return store.saveProject(input)
  })
  handle('saveFinding', (input) => store.saveFinding(input))
  handle('saveMemory', (input) => store.saveMemory(input))
  handle('saveRoutes', (input) => store.saveRoutes(input))
  handle('remove', (kind, id) => {
    if (kind !== 'agent' && kind !== 'finding' && kind !== 'memory') throw new Error('Use the project removal dialog.')
    store.remove(kind, id)
  })
  handle('previewProjectRemoval', planRemoval)
  handle('removeProject', async (id, action, path) => {
    if (removingProject) throw new Error('Wait for project removal to finish.')
    if(bench.busy(id)) throw new Error('Stop the active workbench run first.')
    const plan = planRemoval(id)
    if (plan.action !== action || plan.path !== path) throw new Error('The project folder changed. Review the removal again.')
    removingProject = true
    try {
      if (plan.action === 'recycle') {
        if (terminals.usesDirectory(plan.path)) throw new Error('Close the terminal tabs for this project first.')
        try { await shell.trashItem(plan.path) }
        catch { throw new Error('Windows could not move this folder to the Recycle Bin. The project is still registered.') }
      }
      store.remove('project', id)
    } finally { removingProject = false }
  })
  handle('copy', async (value) => {
    if (typeof value !== 'string' || value.length > 2_000_000) throw new Error('Clipboard text is too large.')
    await clipboard.writeText(value)
  })
  handle('open', (link) => testData ? undefined : openProviderLink(link))
  handle('launch', async (input) => {
    if (removingProject) throw new Error('Wait for project removal to finish.')
    if (!input || !['chat', 'project'].includes(input.mode) || typeof input.includeProjectMemory !== 'boolean' ||
        typeof input.includeResearch !== 'boolean' || typeof input.useObscura !== 'boolean' ||
        typeof input.allowLocalSites !== 'boolean' || (input.allowLocalSites && !input.useObscura) ||
        typeof input.task !== 'string' || input.task.length > 6000 ||
        (input.effort !== null && !['low', 'medium', 'high'].includes(input.effort))) {
      throw new Error('Choose a supported Codex mode and reasoning level.')
    }
    const storage = app.getPath('userData')
    const bundledObscura = app.isPackaged
      ? join(__dirname, '..', '..', 'obscura', 'obscura.exe')
      : join(__dirname, '..', '..', 'vendor', 'obscura', 'obscura.exe')
    const localObscura = join(storage, 'obscura', 'obscura.exe')
    const obscuraExecutable = statSync(localObscura, { throwIfNoEntry: false })?.isFile()
      ? localObscura : bundledObscura
    const launchOptions = { ...input, obscuraExecutable }
    const launch = providerAction('codex', 'launch')
    const revision = dataRevision
    if (input.mode === 'chat') {
      const directory = join(storage, 'chat-workspace')
      mkdirSync(directory, { recursive: true })
      const command = await launch(null, directory, storage, launchOptions)
      if (revision !== dataRevision) throw new Error('Studio data was restored. Start a new session.')
      if (removingProject) throw new Error('Wait for project removal to finish.')
      return { ...terminals.start(command), effort: input.effort, projectId: null, isCodex: true }
    }
    const project = input.projectId ? store.get<Project>('project', input.projectId) : null
    const id = input.agentId ?? project?.agentId
    const agent = id ? store.get<Agent>('agent', id) : null
    const directory = project?.path ?? (agent?.source && dirname(agent.source))
    if (!directory) throw new Error('Choose a project folder before launching this agent.')
    const memory = input.includeProjectMemory && project ? projectMemoryInstructions(store.projectMemories(project.id), project.brief) : ''
    const research = input.includeResearch && project
      ? researchLibraryInstructions(relevantResearch(store.snapshot().findings, project.id,
        [input.task, project.name, project.brief ?? '', agent?.name ?? '', agent?.role ?? ''].join(' '))) : ''
    const command = await launch(agent, directory, storage, { ...launchOptions, projectMemory: memory, researchContext: research })
    if (revision !== dataRevision) throw new Error('Studio data was restored. Start a new session.')
    if (removingProject) throw new Error('Wait for project removal to finish.')
    if(project) command.checkpoint=()=>bench.history(project).beginSourceRun('Interactive Codex session')
    return { ...terminals.start(command), effort: input.effort, projectId: project?.id ?? null, isCodex: true }
  })
  handle('usage', () => providerAction('codex', 'usage')(app.getPath('userData')))
  handle('startShell', (kind, projectId) => {
    if (removingProject) throw new Error('Wait for project removal to finish.')
    const directory = projectId ? store.get<Project>('project', projectId).path : homedir()
    return { ...terminals.start(shellCommand(kind, directory)), projectId }
  })
  handle('getProjectBuildTool', (id) => projectBuildTool(store.get<Project>('project', id).path))
  handle('runProjectAction', (id, action) => {
    if (removingProject) throw new Error('Wait for project removal to finish.')
    const project = store.get<Project>('project', id)
    const command = { ...buildCommand(project.path, action), checkpoint:()=>bench.history(project).beginSourceRun('Project '+action) }
    if (action !== 'build' && action !== 'debug') return { ...terminals.start(command), projectId:id, action:true }
    return { ...terminals.start(command, (exitCode) => {
      try { store.recordBuild(id, project.path, { mode: action, exitCode, finishedAt: new Date().toISOString() }) }
      catch (error) { console.error('Could not save project build result:', error) }
    }), projectId:id }
  })
  handle('terminalAttach', (id) => terminals.attach(id))
  handle('terminalInput', (id, data) => terminals.input(id, data))
  handle('terminalResize', (id, columns, rows) => terminals.resize(id, columns, rows))
  handle('terminalClose', (id) => terminals.close(id))
  handle('terminalAck', (id, count) => terminals.acknowledge(id, count))
  handle('terminalClipboard', async () => {
    const value = await clipboard.readText()
    if (value.length > 990_000) throw new Error('The clipboard is too large for a single terminal paste.')
    return value
  })
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    const directory = app.getPath('userData')
    mkdirSync(directory, { recursive: true })
    bench = new Workbench(directory)
    prefs = new WorkbenchPreferences(join(directory, 'workbench.json'))
    store = new StudioStore(join(directory, 'studio.sqlite'))
    store.initialize(home)
    register()
    openWindow()
  }).catch((error: Error) => {
    dialog.showErrorBox('YemLabs Agent Studio could not start', error.message)
    app.exit(1)
  })
  app.on('window-all-closed', () => app.quit())
  let quitting = false
  app.on('before-quit', event => {
    bench?.close()
    prefs?.flush()
    if (!quitting && terminals.hasSessions()) {
      event.preventDefault()
      quitting = true
      void terminals.shutdown().finally(() => app.quit())
    }
  })
  app.on('will-quit', () => store?.close())
}
