import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { dirname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

if (process.platform !== 'win32') throw new Error('Run packaging on Windows.')
const require = createRequire(import.meta.url)
const manifest = require('../package.json')
const runtime = dirname(require('electron'))
const target = resolve(process.argv[2] ?? 'dist/package')
const name = 'YemLabs Agent Studio'
const archive = join(target, 'YemLabs-Agent-Studio-Windows-' + process.arch + '.zip')
if (existsSync(archive)) throw new Error('Choose a destination without an existing Windows ZIP.')
mkdirSync(target, { recursive: true })
const scratch = mkdtempSync(resolve('dist', 'package-stage-'))
const stage = join(scratch, name)
const app = join(stage, 'resources', 'app')
cpSync(runtime, stage, { recursive: true, filter: (source) => !source.endsWith('default_app.asar') })
renameSync(join(stage, 'electron.exe'), join(stage, name + '.exe'))
const iconResult = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/set-windows-icon.ps1',
  '-Executable', join(stage, name + '.exe'), '-Icon', 'brand/yemlabs.ico'], { stdio: 'inherit' })
if (iconResult.error || iconResult.status) throw iconResult.error ?? new Error('Could not set the YemLabs Windows app icon.')
mkdirSync(app, { recursive: true })
cpSync('dist/desktop', join(app, 'dist', 'desktop'), { recursive: true })
cpSync('dist/src', join(app, 'dist', 'src'), { recursive: true })
cpSync('dist/ui', join(app, 'dist', 'ui'), { recursive: true })
cpSync('brand', join(app, 'brand'), { recursive: true })
const nativePackage = join('node_modules', 'node-pty')
const nativeDestination = join(app, nativePackage)
mkdirSync(nativeDestination, { recursive: true })
cpSync(join(nativePackage, 'package.json'), join(nativeDestination, 'package.json'))
cpSync(join(nativePackage, 'LICENSE'), join(nativeDestination, 'LICENSE'))
cpSync(join(nativePackage, 'lib'), join(nativeDestination, 'lib'), {
  recursive: true, filter: (path) => !/\.test\.js|\.map$/.test(path)
})
const prebuilt = join('prebuilds', 'win32-' + process.arch)
cpSync(join(nativePackage, prebuilt), join(nativeDestination, prebuilt), {
  recursive: true, filter: (path) => !path.endsWith('.pdb')
})
for (const dependency of ['xterm', 'addon-fit']) {
  cpSync(join('node_modules', '@xterm', dependency, 'LICENSE'), join(stage, 'LICENSE-' + dependency + '.txt'))
}
cpSync('README.md', join(stage, 'Read me.md'))
cpSync('LICENSE', join(stage, 'LICENSE-YemLabs.txt'))
for (const dependency of ['react', 'react-dom', 'scheduler', 'lucide-react']) {
  cpSync(join('node_modules', dependency, 'LICENSE'), join(stage, 'LICENSE-' + dependency + '.txt'))
}
writeFileSync(join(app, 'package.json'), JSON.stringify({
  name: manifest.name, version: manifest.version, productName: name, main: manifest.main
}, null, 2))
for (const filename of ['Update Studio.cmd', 'Update Studio.ps1']) {
  cpSync(join('scripts', filename), join(stage, filename))
}
const releaseFiles = []
function inventory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) inventory(path)
    else if (entry.isFile()) releaseFiles.push({
      path: relative(stage, path).replaceAll('\\', '/'),
      hash: createHash('sha256').update(readFileSync(path)).digest('hex')
    })
    else throw new Error('Unexpected file type in the Windows package.')
  }
}
inventory(stage)
writeFileSync(join(stage, 'studio-release.json'), JSON.stringify({ version: manifest.version, files: releaseFiles }, null, 2))
const result = spawnSync('tar.exe', ['-a', '-cf', archive, '-C', scratch, name], { stdio: 'inherit' })
if (result.error || result.status) throw result.error ?? new Error('Windows could not create the ZIP.')
console.log(archive)
console.log(join(stage, name + '.exe'))

