import { openSync, closeSync, fstatSync, readSync, writeFileSync } from 'node:fs'
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'
import { isAbsolute } from 'node:path'
import { projectBriefLimit, reasoningPolicies, taskTypes } from '../src/contracts.ts'
import type { BackupData } from '../src/contracts.ts'

export const backupGroups = ['agents', 'projects', 'skills', 'findings', 'memories'] as const
export type Backup = { createdAt: string; data: BackupData }
const maxBytes = 64 * 1024 * 1024
const filename = Buffer.from('studio-backup.json')
const localSize = 30 + filename.length
const directorySize = 46 + filename.length

// Studio ZIPs have one deflated member and no extra fields. Nothing is extracted to disk.
function zipHeaders(compressed: number, size: number, checksum: number) {
  const local = Buffer.alloc(localSize)
  const directory = Buffer.alloc(directorySize + 22)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(8, 8)
  local.writeUInt16LE(33, 12) // DOS date: January 1, 1980
  local.writeUInt32LE(checksum, 14)
  local.writeUInt32LE(compressed, 18)
  local.writeUInt32LE(size, 22)
  local.writeUInt16LE(filename.length, 26)
  filename.copy(local, 30)
  directory.writeUInt32LE(0x02014b50)
  directory.writeUInt16LE(20, 4)
  local.copy(directory, 6, 4, 28)
  filename.copy(directory, 46)
  directory.writeUInt32LE(0x06054b50, directorySize)
  directory.writeUInt16LE(1, directorySize + 8)
  directory.writeUInt16LE(1, directorySize + 10)
  directory.writeUInt32LE(directorySize, directorySize + 12)
  directory.writeUInt32LE(localSize + compressed, directorySize + 16)
  return { local, directory }
}

export function writeBackup(path: string, data: BackupData) {
  const body = Buffer.from(JSON.stringify({ format: 'yemlabs-studio-backup', version: 1, createdAt: new Date().toISOString(), data }))
  if (body.length > maxBytes) throw new Error('Studio data exceeds the 64 MB backup limit.')
  const compressed = deflateRawSync(body)
  const { local, directory } = zipHeaders(compressed.length, body.length, crc32(body))
  writeFileSync(path, Buffer.concat([local, compressed, directory]), { flag: 'wx' })
}

type ObjectValue = Record<string, unknown>
const object = (value: unknown): value is ObjectValue => !!value && typeof value === 'object' && !Array.isArray(value)
const string = (value: unknown, max: number) => typeof value === 'string' && value.length <= max
const pathValue = (value: unknown) => typeof value === 'string' && value.length <= 4096 && isAbsolute(value) && !value.includes('\0')
const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value))
const invalid = () => new Error('Choose a valid Studio backup ZIP.')
const buildResult = (value: unknown) => value === undefined || (object(value) &&
  (value.mode === 'build' || value.mode === 'debug') && Number.isSafeInteger(value.exitCode) && date(value.finishedAt))

function validate(value: unknown): Backup {
  if (!object(value) || value.format !== 'yemlabs-studio-backup' || value.version !== 1 || !date(value.createdAt) || !object(value.data)) throw invalid()
  const data = value.data
  const ids = new Map<string, Set<string>>()
  for (const group of backupGroups) {
    const rows = data[group]
    if (!Array.isArray(rows) || rows.length > 50000) throw invalid()
    const seen = new Set<string>()
    ids.set(group, seen)
    for (const row of rows) {
      if (!object(row) || typeof row.id !== 'string' || !row.id || row.id.length > 128 || seen.has(row.id)) throw invalid()
      seen.add(row.id)
    }
  }
  const ref = (group: string, id: unknown) => id === null || (typeof id === 'string' && ids.get(group)?.has(id))
  const rows = (group: typeof backupGroups[number]) => data[group] as ObjectValue[]
  if (!rows('agents').every(a => string(a.name, 512) && string(a.role, 150) && string(a.instructions, maxBytes) &&
      (a.source === null || pathValue(a.source)) && (a.reasoning === undefined || reasoningPolicies.some(p => p === a.reasoning))) ||
      !rows('projects').every(p => string(p.name, 120) && pathValue(p.path) && ref('agents', p.agentId) &&
        (p.managedRoot === undefined || pathValue(p.managedRoot)) && (p.brief === undefined || string(p.brief, projectBriefLimit)) &&
        buildResult(p.lastBuild)) ||
      !rows('skills').every(s => string(s.name, 512) && string(s.description, maxBytes) && string(s.content, maxBytes) && pathValue(s.source)) ||
      !rows('findings').every(f => string(f.title, 160) && string(f.query, 16000) && string(f.body, 250000) &&
        string(f.sources, 24000) && string(f.provider, 80) && (f.kind === 'research' || f.kind === 'review') && ref('projects', f.projectId) && date(f.savedAt)) ||
      !rows('memories').every(m => string(m.title, 160) && string(m.summary, 6000) && string(m.decisions, 4000) &&
        string(m.changedFiles, 4000) && string(m.nextSteps, 4000) && ref('projects', m.projectId) && date(m.savedAt))) throw invalid()
  const routes = data.routes
  if (!object(routes) || !taskTypes.every(kind => ['codex', 'gemini', 'local'].some(provider => provider === routes[kind]))) throw invalid()
  return { createdAt: value.createdAt as string, data: data as BackupData }
}

export function readBackup(path: string): Backup {
  const fd = openSync(path, 'r')
  let zip: Buffer
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.size < localSize + directorySize + 22 || stat.size > maxBytes + 1024 * 1024) throw invalid()
    zip = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < zip.length) {
      const count = readSync(fd, zip, offset, zip.length - offset, offset)
      if (!count) throw invalid()
      offset += count
    }
  } finally { closeSync(fd) }
  try {
    const checksum = zip.readUInt32LE(14)
    const compressed = zip.readUInt32LE(18)
    const size = zip.readUInt32LE(22)
    const end = localSize + compressed
    if (!size || size > maxBytes || end + directorySize + 22 !== zip.length) throw invalid()
    const { local, directory } = zipHeaders(compressed, size, checksum)
    if (!zip.subarray(0, localSize).equals(local) || !zip.subarray(end).equals(directory)) throw invalid()
    const body = inflateRawSync(zip.subarray(localSize, end), { maxOutputLength: size })
    if (body.length !== size || crc32(body) !== checksum) throw invalid()
    return validate(JSON.parse(body.toString('utf8')))
  } catch { throw invalid() }
}
