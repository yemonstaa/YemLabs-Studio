import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import { projectActions } from '../src/contracts.ts'
import type { ProjectAction, ProjectBuildTool } from '../src/contracts.ts'
import { shellCommand } from './terminals.ts'

const commands: Record<ProjectBuildTool, Record<ProjectAction, string>> = {
  Gradle: { build: 'build', clean: 'clean', debug: 'build --stacktrace --info', test: 'test' },
  Maven: { build: 'package', clean: 'clean', debug: '-e -X package', test: 'test' }
}

export function projectBuildTool(directory: string): ProjectBuildTool | null {
  // cmd.exe cannot use a UNC path as its working directory.
  if (!/^[a-z]:[\\/]/i.test(directory)) return null
  const hasFile = (name: string) => lstatSync(join(directory, name), { throwIfNoEntry: false })?.isFile()
  if (hasFile('gradlew.bat') && ['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts'].some(hasFile)) return 'Gradle'
  if (hasFile('mvnw.cmd') && hasFile('pom.xml')) return 'Maven'
  return null
}

export function buildCommand(directory: string, action: ProjectAction) {
  if (!projectActions.includes(action)) throw new Error('Choose a supported project action.')
  const tool = projectBuildTool(directory)
  if (!tool) throw new Error('No Gradle or Maven wrapper found in the saved project folder.')
  const wrapper = tool === 'Gradle' ? 'gradlew.bat' : 'mvnw.cmd'
  const shell = shellCommand('cmd', directory)
  return {
    ...shell,
    args: ['/D', '/V:OFF', '/C', '.\\' + wrapper, ...commands[tool][action].split(' ')],
    title: tool + ' ' + (action === 'debug' ? 'debug build' : action),
    projectAction: true
  }
}
