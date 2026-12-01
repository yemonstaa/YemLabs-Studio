const reserved = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i

export function projectFolderError(name: string) {
  const folder = name.trim()
  if (!folder) return 'Enter a project name.'
  if (/[<>:"/\\|?*\x00-\x1f]/.test(folder) || folder.endsWith('.') ||
      reserved.test(folder.split('.')[0].trimEnd())) {
    return 'Choose a project name you can use as a Windows folder name.'
  }
  return null
}

export function previewProjectPath(parent: string, name: string) {
  return parent.trim().replace(/[\\/]+$/, '') + '\\' + name.trim()
}
