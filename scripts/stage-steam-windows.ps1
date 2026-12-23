[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^\d+$')]
  [string]$AppId,

  [Parameter(Mandatory = $true)]
  [string]$BootstrapperPath,

  [string]$ReleaseDirectory,

  [switch]$CleanStage
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($ReleaseDirectory)) {
  $ReleaseDirectory = Join-Path $projectRoot 'release\windows-x64'
}

$releaseRoot = [System.IO.Path]::GetFullPath($ReleaseDirectory)
$bootstrapper = [System.IO.Path]::GetFullPath($BootstrapperPath)
$template = Join-Path $projectRoot 'steam\windows\installscript.vdf.template'

function Assert-ChildPath([string]$Candidate, [string]$Parent) {
  $candidateFull = [System.IO.Path]::GetFullPath($Candidate)
  $parentFull = [System.IO.Path]::GetFullPath($Parent).TrimEnd([System.IO.Path]::DirectorySeparatorChar)
  if (-not $candidateFull.StartsWith($parentFull + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to modify a path outside the Steam staging directory: $candidateFull"
  }
  return $candidateFull
}

function Get-Sha256Hex([string]$FilePath) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $stream = [System.IO.File]::OpenRead($FilePath)
  try {
    return [System.BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '')
  }
  finally {
    $stream.Dispose()
    $sha.Dispose()
  }
}

$stageParent = Assert-ChildPath (Join-Path $projectRoot 'steam\stage') $projectRoot
$stageRoot = Assert-ChildPath (Join-Path $stageParent 'windows-x64') $stageParent

if (-not (Test-Path -LiteralPath $releaseRoot -PathType Container)) {
  throw "Windows publish directory was not found: $releaseRoot. Run npm run pack:win first."
}
if (-not (Test-Path -LiteralPath (Join-Path $releaseRoot 'LostRedemption.exe') -PathType Leaf)) {
  throw "LostRedemption.exe is missing from the publish directory: $releaseRoot"
}
if (-not (Test-Path -LiteralPath (Join-Path $releaseRoot 'web\index.html') -PathType Leaf)) {
  throw "web\\index.html is missing from the publish directory: $releaseRoot"
}
if (Test-Path -LiteralPath (Join-Path $releaseRoot 'web\.git')) {
  throw "The publish directory contains web\\.git. Re-run npm run pack:win from the updated project."
}
if (-not (Test-Path -LiteralPath $bootstrapper -PathType Leaf)) {
  throw "WebView2 Bootstrapper was not found: $bootstrapper"
}
if ((Split-Path -Leaf $bootstrapper) -ine 'MicrosoftEdgeWebView2Setup.exe') {
  throw 'The Bootstrapper must be named MicrosoftEdgeWebView2Setup.exe. Use the official Microsoft Evergreen Bootstrapper.'
}

$signature = Get-AuthenticodeSignature -FilePath $bootstrapper
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike '*Microsoft Corporation*') {
  throw "The Bootstrapper signature is invalid or not from Microsoft Corporation: $($signature.Status)"
}
if (Test-Path -LiteralPath $stageRoot) {
  if (-not $CleanStage) {
    throw "The staging directory already exists: $stageRoot. Re-run with -CleanStage to remove only this verified staging directory and create a fresh stage."
  }
  Remove-Item -LiteralPath $stageRoot -Recurse -Force
}

New-Item -ItemType Directory -Path $stageRoot | Out-Null
Get-ChildItem -LiteralPath $releaseRoot -Force | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $stageRoot -Recurse -Force
}

$redist = Join-Path $stageRoot 'redist'
New-Item -ItemType Directory -Path $redist | Out-Null
Copy-Item -LiteralPath $bootstrapper -Destination (Join-Path $redist 'MicrosoftEdgeWebView2Setup.exe')

$installScript = (Get-Content -LiteralPath $template -Raw).Replace('<APPID>', $AppId)
[System.IO.File]::WriteAllText(
  (Join-Path $stageRoot 'installscript.vdf'),
  $installScript,
  [System.Text.UTF8Encoding]::new($false))

$hashRows = Get-ChildItem -LiteralPath $stageRoot -File -Recurse | ForEach-Object {
  [pscustomobject]@{
    Path = $_.FullName.Substring($stageRoot.Length).TrimStart('\\')
    Hash = Get-Sha256Hex $_.FullName
    Algorithm = 'SHA256'
  }
}
$hashRows | Export-Csv -LiteralPath (Join-Path $stageRoot 'SHA256SUMS.csv') -NoTypeInformation -Encoding utf8

Write-Host "Steam Windows x64 staging completed: $stageRoot"
Write-Host 'Next: create a Windows x64 Depot with Steamworks ContentBuilder and declare installscript.vdf in its Depot VDF.'
