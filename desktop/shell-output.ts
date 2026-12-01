import { stripVTControlCharacters } from 'node:util'

// Keep the user's prompt and add the standard shell integration exit marker.
export const powerShellPrompt = [
  '$global:YemLabsOriginalPrompt = $function:prompt',
  '$global:YemLabsHistoryId = 0',
  'function global:prompt {',
  '  $ok = $?',
  '  $native = $global:LASTEXITCODE',
  '  $entry = Get-History -Count 1',
  '  if ($entry -and $entry.Id -ne $global:YemLabsHistoryId) {',
  '    $global:YemLabsHistoryId = $entry.Id',
  '    $code = if ($ok) { 0 } elseif ($native -is [int] -and $native -ne 0) { $native } else { 1 }',
  '    [Console]::Write(([string][char]27 + "]633;D;" + $code + [char]7))',
  '  }',
  '  & $global:YemLabsOriginalPrompt',
  '}',
].join('\n')

export class ShellOutput {
  private raw = ''
  private lastFailure = ''
  private tail = ''
  lastCode?: number
  add(chunk: string) {
    const combined = this.tail + chunk
    this.raw = (this.raw + chunk).slice(-24000)
    const marker = /\x1b\]633;D;(-?\d+)(?:\x07|\x1b\\)/g
    for (const match of combined.matchAll(marker)) {
      if (match.index! + match[0].length <= this.tail.length) continue
      this.lastCode = Number(match[1])
      if (this.lastCode !== 0) {
        const end = this.raw.lastIndexOf(match[0])
        this.lastFailure = this.excerpt(end >= 0 ? this.raw.slice(0, end) : this.raw)
      }
    }
    this.tail = combined.slice(-64)
  }
  private excerpt(raw: string) {
    const lines = stripVTControlCharacters(raw).replace(/\r/g, '').split('\n')
    const offset = [...lines].reverse().findIndex((line) => /error|exception|fatal|failed|traceback/i.test(line))
    const last = lines.length - 1 - offset
    return (offset < 0 ? lines.slice(-40) : lines.slice(Math.max(0, last - 4), last + 22))
      .join('\n')
      .trim()
      .slice(-8000)
  }
  context(exitCode: number | null) {
    return exitCode ? this.excerpt(this.raw) : this.lastFailure || this.excerpt(this.raw)
  }
}
