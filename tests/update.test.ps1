$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$appName = 'YemLabs Agent Studio'
$testRoot = Join-Path (Get-Location).Path ('update-test-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$install = Join-Path $testRoot 'install'
$updates = Join-Path $testRoot 'updates'
$updater = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../scripts/Update Studio.ps1')).Path

function Assert-True($value, [string] $message) {
  if (!$value) { throw $message }
}

function New-Release([string] $version, [bool] $verified = $true) {
  $tree = Join-Path $updates $version
  $app = Join-Path $tree $appName
  $package = Join-Path $app 'resources/app'
  New-Item -ItemType Directory -Path $package -Force | Out-Null
  @{ version = $version; name = 'yemlabs-agent-studio' } | ConvertTo-Json |
    Set-Content -LiteralPath (Join-Path $package 'package.json') -Encoding Ascii
  Set-Content -LiteralPath (Join-Path $app "$appName.exe") -Value "Test release $version" -Encoding Ascii
  if ($verified) {
    $files = @(Get-ChildItem -LiteralPath $app -File -Recurse | ForEach-Object {
      $sha = [System.Security.Cryptography.SHA256]::Create()
      try {
        @{ path = $_.FullName.Substring($app.Length + 1).Replace('\', '/');
          hash = [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($_.FullName))).Replace('-', '') }
      } finally { $sha.Dispose() }
    })
    @{ version = $version; files = $files } | ConvertTo-Json -Depth 4 |
      Set-Content -LiteralPath (Join-Path $app 'studio-release.json') -Encoding Ascii
  }
  $zip = Join-Path $updates "$version.zip"
  [System.IO.Compression.ZipFile]::CreateFromDirectory($tree, $zip)
  return $zip
}

function Assert-Retention([string] $latest, [string] $previous) {
  $actual = @(Get-ChildItem -LiteralPath $install -Force | Select-Object -ExpandProperty Name | Sort-Object)
  $expected = @($appName, "YemLabs-Agent-Studio-Previous-v$previous.zip", 'Projects', 'Keep.txt') | Sort-Object
  Assert-True (($actual -join ',') -eq ($expected -join ',')) "Unexpected retained entries: $($actual -join ', ')"
  $package = Get-Content -LiteralPath (Join-Path $install "$appName/resources/app/package.json") -Raw | ConvertFrom-Json
  Assert-True ($package.version -eq $latest) 'The latest executable has the wrong version.'
  Assert-True ((Get-Content -LiteralPath (Join-Path $install 'Projects/My Project/keep.txt')) -eq 'Project contents') 'Project contents changed.'
  Assert-True ((Get-Content -LiteralPath (Join-Path $install 'Keep.txt')) -eq 'Unrelated contents') 'An unrelated file changed.'
}

$starting = (Get-Location).Path
try {
  New-Item -ItemType Directory -Path $updates, (Join-Path $install 'Projects/My Project') -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $install 'Projects/My Project/keep.txt') -Value 'Project contents'
  Set-Content -LiteralPath (Join-Path $install 'Keep.txt') -Value 'Unrelated contents'
  $v3 = New-Release '0.3.0' $false
  $v4 = New-Release '0.4.0' $false
  $v5 = New-Release '0.5.0'
  $v6 = New-Release '0.6.0'
  Copy-Item -LiteralPath (Join-Path $updates "0.3.0/$appName") -Destination (Join-Path $install $appName) -Recurse
  Copy-Item -LiteralPath (Join-Path $updates "0.4.0/$appName") -Destination (Join-Path $install "$appName v0.4.0") -Recurse
  Copy-Item -LiteralPath $v3 -Destination (Join-Path $install 'YemLabs-Agent-Studio-Windows-x64.zip')
  $extra = Join-Path $install "$appName/Personal.txt"
  Set-Content -LiteralPath $extra -Value 'A user file'
  $blocked = $false
  try { & $updater -InstallRoot $install -Archive $v5 -LegacyArchive @($v3, $v4) }
  catch {
    if ($_.Exception.Message -notlike '*changed or additional files*') { throw }
    $blocked = $true
  }
  Assert-True ($blocked -and (Test-Path -LiteralPath $extra)) 'The updater accepted unrecognized files.'
  Remove-Item -LiteralPath $extra
  & $updater -InstallRoot $install -Archive $v5 -LegacyArchive @($v3, $v4)
  Assert-Retention '0.5.0' '0.4.0'
  & $updater -InstallRoot $install -Archive $v6
  Assert-Retention '0.6.0' '0.5.0'
  'Updater migration, retention, project preservation, and file protection passed.'
} finally {
  Set-Location -LiteralPath $starting
  [Environment]::CurrentDirectory = $starting
  if (Test-Path -LiteralPath $testRoot) {
    $safe = (Resolve-Path -LiteralPath $testRoot).Path
    if ((Split-Path -Parent $safe) -ne $starting) { throw 'Unexpected fixture directory.' }
    Remove-Item -LiteralPath $safe -Recurse -Force
  }
}

