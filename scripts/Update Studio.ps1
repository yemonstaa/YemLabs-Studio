[CmdletBinding()]
param(
  [string] $Archive,
  [string] $InstallRoot = (Split-Path -Parent $PSScriptRoot),
  [string[]] $LegacyArchive = @(),
  [ValidateRange(0,120)] [int] $WaitForCloseSeconds = 0
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$appName = 'YemLabs Agent Studio'
$manifestName = 'studio-release.json'
$packagePath = 'resources/app/package.json'
$appFolderPattern = '^YemLabs Agent Studio(?: v[0-9]+\.[0-9]+\.[0-9]+| [0-9]+\.[0-9]+\.[0-9]+ backup)?$'
$zipPattern = '^YemLabs-Agent-Studio-(?:Previous-v[0-9]+\.[0-9]+\.[0-9]+|(?:[0-9]+\.[0-9]+\.[0-9]+-)?Windows-(?:x64|arm64))\.zip$'

function Get-Version($package) {
  if ($package.name -ne 'yemlabs-agent-studio' -or $package.version -notmatch '^\d+\.\d+\.\d+$') {
    throw 'The selected files are not a YemLabs Agent Studio release.'
  }
  return [version]$package.version
}

function Read-ZipText($entry) {
  if ($null -eq $entry -or $entry.Length -gt 4MB) { throw 'The release metadata is missing or too large.' }
  $reader = [System.IO.StreamReader]::new($entry.Open())
  try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Get-ZipRelease([string] $Path) {
  $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    if ($zip.Entries.Count -gt 10000) { throw 'The ZIP contains too many entries.' }
    $expandedSize = 0L
    $entries = @{}
    $files = @{}
    $packageEntry = $null
    $manifestEntry = $null
    foreach ($entry in $zip.Entries) {
      $name = $entry.FullName.Replace('\', '/')
      if (!$name.StartsWith("$appName/") -or $name -match '(?:^|/)\.{1,2}(?:/|$)|:|[\x00-\x1f]|[. ]/' -or
          (($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000) {
        throw 'The ZIP contains an unexpected file path or link.'
      }
      $entryPath = $name.TrimEnd('/')
      if ($name.Contains('//') -or $entryPath -match '[<>:"|?*]|(?:^|/)(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9\u00B9\u00B2\u00B3]) *(?:\.|/|$)' -or
          $entries.ContainsKey($entryPath)) {
        throw 'The ZIP contains an invalid or duplicate Windows path.'
      }
      $entries[$entryPath] = $true
      if ($entry.Length -gt 512MB -or $entry.Length -gt (2GB - $expandedSize)) {
        throw 'The ZIP exceeds the release size limit.'
      }
      $expandedSize += $entry.Length
      if ($name.EndsWith('/')) { continue }
      $relative = $name.Substring($appName.Length + 1)
      if ($files.ContainsKey($relative) -or $relative.EndsWith('.') -or $relative.EndsWith(' ')) {
        throw 'The ZIP has an invalid or duplicate file name.'
      }
      if ($relative -eq $packagePath) { $packageEntry = $entry }
      if ($relative -eq $manifestName) { $manifestEntry = $entry }
      $stream = $entry.Open()
      try { $files[$relative] = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
      finally { $stream.Dispose() }
    }
    $package = (Read-ZipText $packageEntry) | ConvertFrom-Json
    if (!$files.ContainsKey("$appName.exe")) { throw 'The executable is missing from the ZIP.' }
    $verified = $false
    if ($files.ContainsKey($manifestName)) {
      $manifest = (Read-ZipText $manifestEntry) | ConvertFrom-Json
      $manifestFiles = Read-Manifest $manifest $files[$manifestName]
      $verified = $manifest.version -eq $package.version -and (Test-FileHashes $manifestFiles $files)
      if (!$verified) { throw 'The ZIP files do not match the release inventory.' }
    }
    return [pscustomobject]@{ Path = $Path; Version = (Get-Version $package); Files = $files; Verified = $verified }
  } finally {
    $sha.Dispose()
    $zip.Dispose()
  }
}

function Read-Manifest($manifest, [string] $selfHash) {
  $files = @{ $manifestName = $selfHash }
  foreach ($file in $manifest.files) {
    if ($file.path -isnot [string] -or $file.hash -notmatch '^[0-9a-f]{64}$' -or $files.ContainsKey($file.path)) {
      throw 'The release inventory has an invalid entry.'
    }
    $files[$file.path] = $file.hash
  }
  return $files
}

function Test-FileHashes($expected, $actual) {
  if ($expected.Count -ne $actual.Count) { return $false }
  foreach ($name in $expected.Keys) {
    if ($actual[$name] -ne $expected[$name]) { return $false }
  }
  return $true
}

function Get-FileSha([string] $Path) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $stream = [IO.File]::OpenRead($Path)
  try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
  finally { $stream.Dispose(); $sha.Dispose() }
}

function Get-FolderHashes([string] $Folder) {
  $files = @{}
  $pending = [System.Collections.Generic.Stack[string]]::new()
  $pending.Push($Folder)
  while ($pending.Count) {
    $directory = $pending.Pop()
    foreach ($item in Get-ChildItem -LiteralPath $directory -Force) {
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "The app folder contains a link: $($item.FullName)" }
      if ($item.PSIsContainer) {
        if (!(Get-ChildItem -LiteralPath $item.FullName -Force | Select-Object -First 1)) {
          throw "The app folder contains an extra empty directory: $($item.FullName)"
        }
        $pending.Push($item.FullName)
      } else {
        $name = $item.FullName.Substring($Folder.Length + 1).Replace('\', '/')
        $files[$name] = Get-FileSha $item.FullName
      }
    }
  }
  return $files
}

function Assert-DirectChild([string] $Path, [string] $Parent) {
  $item = Get-Item -LiteralPath $Path -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint -or
      (Split-Path -Parent $item.FullName) -ne $Parent) { throw "Unexpected upgrade path: $Path" }
  return $item.FullName
}

function Get-RunningStudio([string[]] $Folders) {
  $paths = @($Folders | ForEach-Object { Join-Path $_ "$appName.exe" })
  return @(Get-Process -Name $appName -ErrorAction SilentlyContinue | Where-Object { $_.Path -in $paths })
}

$rootItem = Get-Item -LiteralPath $InstallRoot -Force
if (!$rootItem.PSIsContainer -or $rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint) {
  throw 'Choose the regular folder containing Studio and Projects.'
}
$root = $rootItem.FullName
if (!$Archive) {
  Add-Type -AssemblyName System.Windows.Forms
  $picker = New-Object System.Windows.Forms.OpenFileDialog
  try {
    $picker.Title = 'Choose a newer YemLabs Agent Studio ZIP'
    $picker.Filter = 'Studio releases (*.zip)|*.zip'
    if ($picker.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
    $Archive = $picker.FileName
  } finally { $picker.Dispose() }
}
$incoming = Get-ZipRelease (Resolve-Path -LiteralPath $Archive).Path
if (!$incoming.Verified) { throw 'Choose a new Studio ZIP with a release inventory.' }
$references = @{}
foreach ($oldArchive in $LegacyArchive) {
  $old = Get-ZipRelease (Resolve-Path -LiteralPath $oldArchive).Path
  $references[$old.Version.ToString()] = $old
}

$installs = @()
foreach ($item in Get-ChildItem -LiteralPath $root -Directory -Force) {
  if ($item.Name -notmatch $appFolderPattern) { continue }
  $folder = Assert-DirectChild $item.FullName $root
  $hashes = Get-FolderHashes $folder
  $package = Get-Content -LiteralPath (Join-Path $folder $packagePath) -Raw | ConvertFrom-Json
  $version = Get-Version $package
  $reference = $references[$version.ToString()]
  if ($reference) {
    $expected = $reference.Files
  } else {
    $manifest = Get-Content -LiteralPath (Join-Path $folder $manifestName) -Raw | ConvertFrom-Json
    if ($manifest.version -ne $package.version) { throw "The release inventory version differs in $folder" }
    $expected = Read-Manifest $manifest $hashes[$manifestName]
  }
  if (!(Test-FileHashes $expected $hashes)) { throw "Studio found changed or additional files in $folder. Move those files to a project folder before updating." }
  $installs += [pscustomobject]@{ Path = $folder; Version = $version; Files = $hashes; Reference = $reference }
}

$previous = $installs | Sort-Object Version -Descending | Select-Object -First 1
if (!$previous -or $incoming.Version -le $previous.Version) { throw 'Choose a release newer than the installed copies.' }
$oldZips = @{}
foreach ($item in Get-ChildItem -LiteralPath $root -File -Force) {
  if ($item.Name -notmatch $zipPattern) { continue }
  $file = Assert-DirectChild $item.FullName $root
  $info = Get-ZipRelease $file
  $reference = $references[$info.Version.ToString()]
  if (!$info.Verified -and (!$reference -or !(Test-FileHashes $reference.Files $info.Files))) {
    throw "The updater could not verify this app ZIP: $file"
  }
  if ($info.Version -gt $incoming.Version) { throw "There is a newer release ZIP in $root" }
  $oldZips[$file] = Get-FileSha $file
}
$installPaths = @($installs | ForEach-Object { $_.Path })
$closeDeadline = (Get-Date).AddSeconds($WaitForCloseSeconds)
while ((Get-RunningStudio $installPaths).Count -and (Get-Date) -lt $closeDeadline) { Start-Sleep -Seconds 2 }
if ((Get-RunningStudio $installPaths).Count) { throw 'Close all Studio windows before updating. No installed versions have been moved.' }

$staging = Join-Path $root ('.studio-update-' + [Guid]::NewGuid().ToString('N'))
$displaced = Join-Path $staging 'retired'
$incomingFolder = Join-Path $staging 'incoming'
$latest = Join-Path $root $appName
$backupName = "YemLabs-Agent-Studio-Previous-v$($previous.Version).zip"
$backupPath = Join-Path $root $backupName
$archived = Join-Path $staging $backupName
$legacyPrevious = $previous.Reference -and !$previous.Reference.Verified
$moved = @()
$latestPlaced = $false
$previousPlaced = $false
$committed = $false
Set-Location -LiteralPath $root
[Environment]::CurrentDirectory = $root
try {
  New-Item -ItemType Directory -Path $staging, $displaced, $incomingFolder | Out-Null
  [System.IO.Compression.ZipFile]::ExtractToDirectory($incoming.Path, $incomingFolder)
  $candidate = Assert-DirectChild (Join-Path $incomingFolder $appName) $incomingFolder
  if (!(Test-FileHashes $incoming.Files (Get-FolderHashes $candidate))) { throw 'The extracted update failed verification.' }
  if ($legacyPrevious) {
    $archiveSource = Join-Path $staging 'archive-source'
    [System.IO.Compression.ZipFile]::ExtractToDirectory($previous.Reference.Path, $archiveSource)
    $backupApp = Assert-DirectChild (Join-Path $archiveSource $appName) $archiveSource
    $backupFiles = @($previous.Files.GetEnumerator() | ForEach-Object { @{ path = $_.Key; hash = $_.Value } })
    $backupManifest = @{ version = $previous.Version.ToString(); files = $backupFiles } | ConvertTo-Json -Depth 4
    [IO.File]::WriteAllText((Join-Path $backupApp $manifestName), $backupManifest)
    [System.IO.Compression.ZipFile]::CreateFromDirectory($archiveSource, $archived)
  } elseif ((Split-Path -Leaf $previous.Path) -eq $appName) {
    [System.IO.Compression.ZipFile]::CreateFromDirectory($previous.Path, $archived,
      [System.IO.Compression.CompressionLevel]::Optimal, $true)
  } else {
    $archiveSource = Join-Path $staging 'archive-source'
    New-Item -ItemType Directory -Path $archiveSource | Out-Null
    Copy-Item -LiteralPath $previous.Path -Destination (Join-Path $archiveSource $appName) -Recurse
    [System.IO.Compression.ZipFile]::CreateFromDirectory($archiveSource, $archived)
  }
  $backup = Get-ZipRelease $archived
  if ($legacyPrevious) { $backup.Files.Remove($manifestName) }
  if (!$backup.Verified -or $backup.Version -ne $previous.Version -or !(Test-FileHashes $previous.Files $backup.Files)) {
    throw 'The previous-version ZIP did not match the installed copy.'
  }
  if ((Get-RunningStudio $installPaths).Count) { throw 'Studio opened during preparation. Close it before trying the update again.' }

  foreach ($item in @($installPaths) + @($oldZips.Keys)) {
    $source = Assert-DirectChild $item $root
    $retired = Join-Path $displaced (Split-Path -Leaf $source)
    Move-Item -LiteralPath $source -Destination $retired
    $moved += [pscustomobject]@{ Original = $source; Staged = $retired }
    if ($oldZips.ContainsKey($source)) {
      if ((Get-FileSha $retired) -ne $oldZips[$source]) {
        throw "The ZIP changed during the update: $source"
      }
    } else {
      $original = $installs | Where-Object { $_.Path -eq $source } | Select-Object -First 1
      if (!(Test-FileHashes $original.Files (Get-FolderHashes $retired))) {
        throw "The app files changed during the update: $source"
      }
    }
  }
  Move-Item -LiteralPath $candidate -Destination $latest
  $latestPlaced = $true
  Move-Item -LiteralPath $archived -Destination $backupPath
  $previousPlaced = $true
  $committed = $true
} catch {
  if ($previousPlaced) { Move-Item -LiteralPath $backupPath -Destination $archived }
  if ($latestPlaced) { Move-Item -LiteralPath $latest -Destination (Join-Path $incomingFolder $appName) }
  foreach ($item in $moved) { Move-Item -LiteralPath $item.Staged -Destination $item.Original }
  throw
} finally {
  if (Test-Path -LiteralPath $staging) {
    $safe = Assert-DirectChild $staging $root
    if ($committed -or !(Get-ChildItem -LiteralPath $displaced -Force -ErrorAction SilentlyContinue | Select-Object -First 1)) {
      Remove-Item -LiteralPath $safe -Recurse -Force
    }
  }
}
[pscustomobject]@{
  Latest = Join-Path $latest "$appName.exe"
  Version = $incoming.Version.ToString()
  PreviousZip = $backupPath
  RetiredCopies = $moved.Count
} | Format-List

