import { readdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { readText } from './workspace-files.ts'

const skipped =
  /^(node_modules|vendor|dist|build|target|out|coverage|logs|cache|\.gradle|\.idea|\.git|\.next|world(?:_nether|_the_end)?)$/i
const source =
  /(?:\.(?:[cm]?[jt]sx?|java|kt|kts|gradle|xml|properties|ya?ml|toml|json|md|css|s[ac]ss|html?|py|go|rs|cs|c|cc|cpp|h|hpp|sql|sh|ps1|cmd|bat|txt|vue|svelte)|^(?:Makefile|Dockerfile|\.yemlabsrules))$/i

// Interactive sessions can touch arbitrary files. Keep a bounded snapshot of source,
// independent of Git tracking, generated output and the user's repository configuration.
export function captureSource(root: string) {
  const files: Record<string, string> = Object.create(null)
  let bytes = 0,
    scanned = 0
  const visit = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (
        entry.isSymbolicLink() ||
        skipped.test(entry.name) ||
        (entry.name.startsWith('.') && entry.name !== '.yemlabsrules')
      )
        continue
      if (++scanned > 30000)
        throw new Error(
          'Project is too large for an interactive source checkpoint. Choose a smaller project folder.',
        )
      const name = prefix + entry.name,
        path = join(dir, entry.name)
      if (entry.isDirectory()) {
        visit(path, name + '/')
        continue
      }
      if (!entry.isFile() || !source.test(entry.name) || lstatSync(path).size > 256000) continue
      let text: string | null
      try {
        text = readText(root, name)
      } catch (error) {
        if (error instanceof TypeError || String(error).includes('binary file')) continue
        throw error
      }
      if (text !== null) {
        bytes += Buffer.byteLength(text)
        if (bytes > 8_000_000)
          throw new Error('Source checkpoint exceeds 8 MB. Use the workbench to edit selected files.')
        files[name] = text
      }
    }
  }
  visit(root, '')
  return files
}
