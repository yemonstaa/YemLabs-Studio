import { lstatSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative } from 'node:path'
import type { Project, ProjectRemoval } from '../src/contracts.ts'

export function within(directory: string, path: string) {
  const remainder = relative(directory, path)
  return remainder === '' || (!isAbsolute(remainder) && !/^\.\.(?:[\\/]|$)/.test(remainder))
}

export function projectRemoval(project: Project, projects: Project[], projectsRoot: string, protectedPaths: string[]): ProjectRemoval {
  const base = { id: project.id, name: project.name, path: project.path }
  const unlink = (reason: string): ProjectRemoval => ({ ...base, action: 'unlink', reason })
  if (project.restored) return unlink('Studio restored this registration from a backup. Removing it keeps the linked folder.')
  let folder: string
  let defaultRoot = projectsRoot
  try { defaultRoot = realpathSync(projectsRoot) } catch { /* The default folder may not exist. */ }
  const managedParent = project.managedRoot ?? projectsRoot
  try {
    if (!lstatSync(project.path).isDirectory()) return unlink('This folder is a link or is no longer a directory.')
    folder = realpathSync(project.path)
    const parent = realpathSync(managedParent)
    if (relative(project.path, folder) !== '' || relative(parent, dirname(folder)) !== '') {
      return unlink('Studio recycles dedicated project folders. It can remove this registration and keep the linked folder.')
    }
  } catch {
    return unlink('The project folder is unavailable. You can remove the registration.')
  }

  const rootOrProtected = protectedPaths.some((path) => within(folder, path) || within(path, folder))
  const containsOtherProject = projects.some((item) => item.id !== project.id && within(folder, item.path))
  if (rootOrProtected || containsOtherProject || within(folder, defaultRoot)) {
    return unlink('This folder is shared or protected, so Studio will remove only the registration.')
  }
  return { ...base, path: folder, action: 'recycle', reason: 'Windows will move this folder and its contents to the Recycle Bin.' }
}

