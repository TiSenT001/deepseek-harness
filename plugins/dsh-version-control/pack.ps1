#Requires -Version 5.1
<#
.SYNOPSIS
  Rebuild this single-plugin folder from the workspace source packages.

.DESCRIPTION
  Bundles the host half, copies its declarations and generated Typert artifacts,
  and rewrites the browser half to this folder's package id in lib/. Run after
  changing packages/scm/scm or packages/scm/client-ui-scm, then reinstall this
  folder as a bundle.
#>
param(
  [string]$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
)

$ErrorActionPreference = 'Stop'
$hostPkg = Join-Path $Repo 'packages\scm\scm'
$uiPkg = Join-Path $Repo 'packages\scm\client-ui-scm'
$lib = Join-Path $PSScriptRoot 'lib'

Write-Host 'compiling host and ui declarations' -ForegroundColor Cyan
& pnpm --dir $Repo exec tsc -b (Join-Path $hostPkg 'tsconfig.host.json') (Join-Path $uiPkg 'tsconfig.json')
if ($LASTEXITCODE -ne 0) { throw 'tsc failed' }

Write-Host 'bundling the host half' -ForegroundColor Cyan
# The Host runtime comes from the repository tsdown pass; tsc emits declarations only.
& pnpm --dir $Repo exec tsdown --config-loader native --env.DSH_BUILD_FACE host
if ($LASTEXITCODE -ne 0) { throw 'host bundle failed' }

Write-Host 'generating typert artifacts' -ForegroundColor Cyan
# The scm pair is not in the repository's face aggregates, so the repo-wide
# generate-typert pass skips it; the package-local script adds it through a
# temporary aggregate.
& pnpm --dir $Repo exec tsx (Join-Path $hostPkg 'scripts\generate-typert.ts')
if ($LASTEXITCODE -ne 0) { throw 'typert generation failed' }

Write-Host 'bundling the browser half' -ForegroundColor Cyan
& pnpm --dir $Repo --filter '@deepseek-ai/dsh-client-ui-scm' run bundle
if ($LASTEXITCODE -ne 0) { throw 'client bundle failed' }

Write-Host 'assembling lib' -ForegroundColor Cyan
Remove-Item $lib -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $lib | Out-Null

# Host half: the bundled runtime and the declarations its package.json exports.
Copy-Item (Join-Path $hostPkg 'lib\index.js') -Destination $lib
Get-ChildItem (Join-Path $hostPkg 'lib\types') -Filter '*.d.ts' |
  Where-Object { $_.Name -notlike 'client.*' } |
  Copy-Item -Destination $lib
# Generated Remote metadata consumed by the Host gateway.
Get-ChildItem (Join-Path $hostPkg 'lib') -File |
  Where-Object { $_.Name -like 'typert.*' } |
  Copy-Item -Destination $lib

# Browser half: the UI bundle, retargeted to this package's module id.
$client = [System.IO.File]::ReadAllText((Join-Path $uiPkg 'lib\client.js'))
$client = $client.Replace('"@deepseek-ai/dsh-client-ui-scm"', '"dsh-version-control"')
[System.IO.File]::WriteAllText((Join-Path $lib 'client.js'), $client, [System.Text.UTF8Encoding]::new($false))
Copy-Item (Join-Path $uiPkg 'lib\client.js.map') -Destination $lib

# Typert manifests and Remote descriptors must name this package, not the source package.
foreach ($file in Get-ChildItem $lib -Filter *.js) {
  $text = [System.IO.File]::ReadAllText($file.FullName)
  $rewritten = $text.Replace('@deepseek-ai/dsh-scm', 'dsh-version-control')
  if ($rewritten -ne $text) {
    [System.IO.File]::WriteAllText($file.FullName, $rewritten, [System.Text.UTF8Encoding]::new($false))
  }
}

# Display metadata.
Copy-Item (Join-Path $hostPkg 'locale') $PSScriptRoot -Recurse -Force
Copy-Item (Join-Path $hostPkg 'icon.svg') $PSScriptRoot -Force

Write-Host ("packed {0} files into {1}" -f (Get-ChildItem $lib -File).Count, $lib) -ForegroundColor Green
