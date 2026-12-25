<#
.SYNOPSIS
  Start the development server for this checkout with a self-contained DSH home.

.DESCRIPTION
  Reads setup\machine.env.ps1 when present, defaults DSH_HOME to <repo>\.dsh-home,
  starts `dsh web` in the background, waits for its URL, and opens the browser.
  Re-running while the server is up only re-opens the current URL.
#>
[CmdletBinding()]
param(
  [int]$Port = 3080,
  [string]$Vault,
  [string]$DshHome,
  [switch]$NoOpen
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$machineEnv = Join-Path $PSScriptRoot 'machine.env.ps1'
if (Test-Path -LiteralPath $machineEnv) { . $machineEnv }

if ([string]::IsNullOrWhiteSpace($DshHome)) { $DshHome = Join-Path $RepoRoot '.dsh-home' }
$env:DSH_HOME = $DshHome
if ($Vault) { $env:OBSIDIAN_VAULT = $Vault }
if ([string]::IsNullOrWhiteSpace($env:DSH_TEMP)) {
  $repoDrive = [System.IO.Path]::GetPathRoot($RepoRoot)
  $userDrive = [System.IO.Path]::GetPathRoot([Environment]::GetFolderPath('UserProfile'))
  if (-not [string]::IsNullOrWhiteSpace($repoDrive) -and $repoDrive -ne $userDrive) {
    $env:DSH_TEMP = Join-Path $repoDrive 'Cache\dsh-temp'
  } else {
    $commonData = [Environment]::GetFolderPath('CommonApplicationData')
    if ([string]::IsNullOrWhiteSpace($commonData)) { $commonData = $env:ProgramData }
    $env:DSH_TEMP = Join-Path $commonData 'dsh-temp'
  }
}

New-Item -ItemType Directory -Force -Path $DshHome | Out-Null
$log = Join-Path $DshHome 'dsh-web.log'
$err = Join-Path $DshHome 'dsh-web.err.log'

function LatestUrl([string]$path, [int]$skip = 0) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  $lines = @(Get-Content -LiteralPath $path -ErrorAction SilentlyContinue)
  $start = [Math]::Max($skip, $lines.Count - 80)
  for ($index = $lines.Count - 1; $index -ge $start; $index -= 1) {
    if ($lines[$index] -match 'dsh web: (http://\S+)') { return $Matches[1].Trim() }
  }
  return $null
}

function Open-Url([string]$url) {
  if ($NoOpen) { Write-Host $url; return }
  Write-Host "Opening $url"
  Start-Process $url
}

$listening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($null -ne $listening) {
  $url = LatestUrl $log
  if ($null -eq $url) {
    Write-Host "Port $Port is already in use but $log has no URL;" -ForegroundColor Yellow
    Write-Host 'stop the other process or pass -Port with a different value.' -ForegroundColor Yellow
    exit 1
  }
  Open-Url $url
  exit 0
}

if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
  Write-Host 'Installing repository dependencies first (node_modules missing)...'
  Push-Location $RepoRoot
  try { pnpm install } finally { Pop-Location }
}

if ([string]::IsNullOrWhiteSpace($env:DEEPSEEK_API_KEY)) {
  Write-Host 'DEEPSEEK_API_KEY is not set; sign in through the GUI account panel or set it in machine.env.ps1.' -ForegroundColor Yellow
}

# The server's TEMP/TMP must be outside the workspace for the Windows ACL
# sandbox. machine.env.ps1 sets DSH_TEMP; the fallback derives a path from the
# checkout and user-profile drives.
$TempDir = $env:DSH_TEMP
New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
$env:TEMP = $TempDir
$env:TMP = $TempDir

# Only URLs appended after this launch count: the log already holds URLs from
# earlier runs, and the newest process prints its token a moment later.
$before = if (Test-Path -LiteralPath $log) { @(Get-Content -LiteralPath $log).Count } else { 0 }
$arguments = @('--import', 'tsx/esm', 'apps/cli/src/bin.ts', 'web', '--no-open', '--port', "$Port")
Write-Host "Starting dsh web on port $Port (DSH_HOME=$DshHome)"
Push-Location $RepoRoot
try {
  Start-Process -FilePath 'node' -ArgumentList $arguments -WorkingDirectory $RepoRoot -WindowStyle Hidden `
    -RedirectStandardOutput $log -RedirectStandardError $err | Out-Null
} finally {
  Pop-Location
}

$deadline = (Get-Date).AddSeconds(90)
$url = $null
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 700
  $url = LatestUrl $log $before
  if ($null -ne $url) { break }
}
if ($null -eq $url) {
  Write-Host 'The server did not report a URL within 90 seconds.' -ForegroundColor Red
  Write-Host "Check $log and $err" -ForegroundColor Red
  exit 1
}
Open-Url $url
