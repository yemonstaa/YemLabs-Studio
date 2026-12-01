import { lstatSync, realpathSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'

export function filePath(directory: string, name: string, allowMissingParents = false) {
  if (typeof name !== 'string' || name.length > 1024) throw new Error('Invalid project path.')
  const parts = name.replaceAll('\\', '/').split('/')
  const root = realpathSync(directory)
  const prefix = root.endsWith(sep) ? root : root + sep
  let path = root
  for (const [i, part] of parts.entries()) {
    if (
      !part ||
      part === '.' ||
      part === '..' ||
      /[\x00-\x1f<>:"|?*~]|[. ]$/.test(part) ||
      /^(\.git.*|node_modules|con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i.test(part)
    )
      throw new Error('Choose a regular project file.')
    path = join(path, part)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (
      stat?.isSymbolicLink() ||
      (i < parts.length - 1 ? (stat ? !stat.isDirectory() : !allowMissingParents) : stat && !stat.isFile())
    ) {
      throw new Error('Choose a file inside an existing project folder without links.')
    }
    if (stat && !realpathSync(path).toLowerCase().startsWith(prefix.toLowerCase()))
      throw new Error('File is outside the project.')
  }
  return path
}
export function readText(directory: string, name: string) {
  const path = filePath(directory, name, true)
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return null
  if (stat.size > 256_000) throw new Error(name + ' exceeds the 256 KB text file limit.')
  const data = readFileSync(path)
  if (data.includes(0)) throw new Error(name + ' is a binary file.')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
}
export function projectRules(directory: string) {
  return ['AGENTS.md', '.yemlabsrules']
    .map((name) => {
      const text = readText(directory, name)
      return text ? name + '\n' + text.slice(0, 6000) : ''
    })
    .filter(Boolean)
    .join('\n\n')
}
