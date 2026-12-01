import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { Preferences } from '../src/contracts.ts'

export function atomicWrite(path: string, data: string | Buffer, mode?: number) {
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    const fd = openSync(temp, 'wx', mode)
    try {
      writeFileSync(fd, data)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
}

export class WorkbenchPreferences {
  value: Preferences = { pins: [], collapsed: false, recipes: [] }
  private timer?: ReturnType<typeof setTimeout>
  private dirty = false
  private path: string
  constructor(path: string) {
    this.path = path
    if (existsSync(path)) this.value = this.validate(JSON.parse(readFileSync(path, 'utf8')))
  }
  private validate(p: Preferences): Preferences {
    if (
      !p ||
      typeof p.collapsed !== 'boolean' ||
      !Array.isArray(p.pins) ||
      p.pins.length > 500 ||
      p.pins.some((id) => typeof id !== 'string' || id.length > 128) ||
      !Array.isArray(p.recipes) ||
      p.recipes.length > 80 ||
      p.recipes.some(
        (r) =>
          !r ||
          typeof r.name !== 'string' ||
          !r.name.trim() ||
          r.name.length > 80 ||
          typeof r.prompt !== 'string' ||
          !r.prompt.trim() ||
          r.prompt.length > 6000,
      )
    ) {
      throw new Error('Invalid workbench preferences.')
    }
    return {
      pins: [...new Set(p.pins)],
      collapsed: p.collapsed,
      recipes: p.recipes.map(({ name, prompt }) => ({ name, prompt })),
    }
  }
  save(p: Preferences) {
    this.value = this.validate(p)
    this.dirty = true
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      try {
        this.flush()
      } catch (error) {
        console.error('Saving workbench preferences failed', error)
      }
    }, 200)
  }
  flush() {
    clearTimeout(this.timer)
    if (this.dirty) {
      atomicWrite(this.path, JSON.stringify(this.value))
      this.dirty = false
    }
  }
}
