import type { Studio, TerminalEvent } from '../src/contracts.ts'
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron')

// Sandboxed preload can require Electron only.
const studio: Studio = {
  chooseContext: (...args) => ipcRenderer.invoke('studio:chooseContext', ...args),
  workState: id=>ipcRenderer.invoke('studio:workState',id),
  workRun: (...args) => ipcRenderer.invoke('studio:workRun', ...args),
  workCancel: (...args) => ipcRenderer.invoke('studio:workCancel', ...args),
  workActivity: (...args) => ipcRenderer.invoke('studio:workActivity', ...args),
  workApply: (...args) => ipcRenderer.invoke('studio:workApply', ...args),
  checkpoints: (...args) => ipcRenderer.invoke('studio:checkpoints', ...args),
  restoreCheckpoint: (...args) => ipcRenderer.invoke('studio:restoreCheckpoint', ...args),
  terminalContext: (...args) => ipcRenderer.invoke('studio:terminalContext', ...args),
  restartTerminal: (...args) => ipcRenderer.invoke('studio:restartTerminal', ...args),
  preferences: () => ipcRenderer.invoke('studio:preferences'),
  savePreferences: value => ipcRenderer.invoke('studio:save-preferences', value),
  snapshot: () => ipcRenderer.invoke('studio:snapshot'),
  createBackup: () => ipcRenderer.invoke('studio:create-backup'),
  previewBackup: () => ipcRenderer.invoke('studio:preview-backup'),
  restoreBackup: (token) => ipcRenderer.invoke('studio:restore-backup', token),
  importDefaults: () => ipcRenderer.invoke('studio:import-defaults'),
  importAgent: () => ipcRenderer.invoke('studio:import-agent'),
  pickFolder: () => ipcRenderer.invoke('studio:pick-folder'),
  saveAgent: (input) => ipcRenderer.invoke('studio:save-agent', input),
  saveProject: (input) => ipcRenderer.invoke('studio:save-project', input),
  saveFinding: (input) => ipcRenderer.invoke('studio:save-finding', input),
  saveMemory: (input) => ipcRenderer.invoke('studio:save-memory', input),
  saveRoutes: (routes) => ipcRenderer.invoke('studio:save-routes', routes),
  remove: (kind, id) => ipcRenderer.invoke('studio:remove', kind, id),
  previewProjectRemoval: (id) => ipcRenderer.invoke('studio:preview-project-removal', id),
  removeProject: (id, action, path) => ipcRenderer.invoke('studio:remove-project', id, action, path),
  open: (link) => ipcRenderer.invoke('studio:open', link),
  copy: (value) => ipcRenderer.invoke('studio:copy', value),
  launch: (input) => ipcRenderer.invoke('studio:launch', input),
  startShell: (kind, projectId) => ipcRenderer.invoke('studio:start-shell', kind, projectId),
  getProjectBuildTool: (projectId) => ipcRenderer.invoke('studio:project-build-tool', projectId),
  runProjectAction: (projectId, action) => ipcRenderer.invoke('studio:project-action', projectId, action),
  terminalAttach: (id) => ipcRenderer.invoke('studio:terminal-attach', id),
  terminalInput: (id, data) => ipcRenderer.invoke('studio:terminal-input', id, data),
  terminalResize: (id, columns, rows) => ipcRenderer.invoke('studio:terminal-resize', id, columns, rows),
  terminalClose: (id) => ipcRenderer.invoke('studio:terminal-close', id),
  terminalAck: (id, count) => ipcRenderer.invoke('studio:terminal-ack', id, count),
  terminalClipboard: () => ipcRenderer.invoke('studio:terminal-clipboard'),
  onTerminalEvent: (listener) => {
    const receive = (_event: Electron.IpcRendererEvent, update: TerminalEvent) => listener(update)
    ipcRenderer.on('studio:terminal-event', receive)
    return () => ipcRenderer.removeListener('studio:terminal-event', receive)
  },
  usage: () => ipcRenderer.invoke('studio:usage')
}
contextBridge.exposeInMainWorld('studio', studio)
