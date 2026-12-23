[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$releaseRoot = [System.IO.Path]::GetFullPath((Join-Path $projectRoot 'release'))
$projectFile = Join-Path $projectRoot 'desktop\windows\LostRedemption.Windows.csproj'

function Assert-ChildPath([string]$Candidate, [string]$Parent) {
  $candidateFull = [System.IO.Path]::GetFullPath($Candidate)
  $parentFull = [System.IO.Path]::GetFullPath($Parent).TrimEnd([System.IO.Path]::DirectorySeparatorChar)
  if (-not $candidateFull.StartsWith($parentFull + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to modify a path outside the release directory: $candidateFull"
  }
  return $candidateFull
}

function Remove-ReleaseChild([string]$Candidate) {
  $target = Assert-ChildPath $Candidate $releaseRoot
  if (Test-Path -LiteralPath $target) {
    Remove-Item -LiteralPath $target -Recurse -Force
  }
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

function Test-PackageArchive([string]$ArchivePath) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::OpenRead($ArchivePath)
  try {
    foreach ($required in @(
      'windows-x64/LostRedemption.exe',
      'windows-x64/web/index.html',
      'windows-x64/Microsoft.Web.WebView2.Wpf.dll'
    )) {
      if ($zip.Entries.FullName -notcontains $required) {
        throw "Archive is missing required entry: $required"
      }
    }
    $unexpected = $zip.Entries.FullName | Where-Object { $_ -match '(^|/)(\.git|node_modules|game\.db)(/|$)' }
    if ($unexpected) {
      throw "Archive unexpectedly contains source or runtime data: $($unexpected -join ', ')"
    }
  }
  finally {
    $zip.Dispose()
  }
}

if (-not (Test-Path -LiteralPath $releaseRoot -PathType Container)) {
  New-Item -ItemType Directory -Path $releaseRoot | Out-Null
}

$publishDirectory = Assert-ChildPath (Join-Path $releaseRoot 'windows-x64') $releaseRoot
$temporaryRoot = Assert-ChildPath (Join-Path $releaseRoot '.pack-windows-tmp') $releaseRoot
$temporaryPublish = Assert-ChildPath (Join-Path $temporaryRoot 'windows-x64') $releaseRoot
$previousPublish = Assert-ChildPath (Join-Path $releaseRoot '.windows-x64-previous') $releaseRoot

$versionText = Get-Content -LiteralPath $projectFile -Raw
$versionMatch = [regex]::Match($versionText, '<Version>([^<]+)</Version>')
if (-not $versionMatch.Success) {
  throw 'Could not read the Windows package version from the project file.'
}
$archiveName = 'LostRedemption-Windows-x64-' + $versionMatch.Groups[1].Value + '.zip'
$archive = Assert-ChildPath (Join-Path $releaseRoot $archiveName) $releaseRoot
$temporaryArchive = Assert-ChildPath (Join-Path $releaseRoot ('.next-' + $archiveName)) $releaseRoot
$previousArchive = Assert-ChildPath (Join-Path $releaseRoot ('.' + $archiveName + '.previous')) $releaseRoot

# 先在 release 下的临时目录产出并检查完整包；构建失败不会删除上一次可运行的发行目录或 ZIP。
Remove-ReleaseChild $temporaryRoot
Remove-ReleaseChild $temporaryArchive
if ((Test-Path -LiteralPath $previousPublish) -or (Test-Path -LiteralPath $previousArchive)) {
  throw 'A previous package backup still exists. Inspect and restore it before running the packer again.'
}
New-Item -ItemType Directory -Path $temporaryRoot | Out-Null

$publishBackedUp = $false
$archiveBackedUp = $false
try {
  & dotnet publish $projectFile -c Release -r win-x64 --self-contained true -o $temporaryPublish
  if ($LASTEXITCODE -ne 0) {
    throw "dotnet publish failed with exit code $LASTEXITCODE"
  }

  foreach ($required in @('LostRedemption.exe', 'web\index.html', 'web\game.js', 'web\style.css')) {
    if (-not (Test-Path -LiteralPath (Join-Path $temporaryPublish $required) -PathType Leaf)) {
      throw "Publish output is missing $required."
    }
  }
  if (Test-Path -LiteralPath (Join-Path $temporaryPublish 'web\.git')) {
    throw 'Publish output unexpectedly contains web\\.git.'
  }

  Compress-Archive -LiteralPath $temporaryPublish -DestinationPath $temporaryArchive -CompressionLevel Optimal
  if (-not (Test-Path -LiteralPath $temporaryArchive -PathType Leaf) -or (Get-Item -LiteralPath $temporaryArchive).Length -eq 0) {
    throw 'Compress-Archive did not produce a non-empty ZIP.'
  }
  Test-PackageArchive $temporaryArchive

  # 两个产物均已就绪后才替换旧发行物；若移动失败，尽量恢复旧目录与旧 ZIP。
  if (Test-Path -LiteralPath $publishDirectory) {
    Move-Item -LiteralPath $publishDirectory -Destination $previousPublish
    $publishBackedUp = $true
  }
  try {
    Move-Item -LiteralPath $temporaryPublish -Destination $publishDirectory
    if (Test-Path -LiteralPath $archive) {
      Move-Item -LiteralPath $archive -Destination $previousArchive
      $archiveBackedUp = $true
    }
    Move-Item -LiteralPath $temporaryArchive -Destination $archive
  }
  catch {
    if (Test-Path -LiteralPath $publishDirectory) {
      Remove-ReleaseChild $publishDirectory
    }
    if ($publishBackedUp -and -not (Test-Path -LiteralPath $publishDirectory)) {
      Move-Item -LiteralPath $previousPublish -Destination $publishDirectory
    }
    if ($archiveBackedUp -and -not (Test-Path -LiteralPath $archive)) {
      Move-Item -LiteralPath $previousArchive -Destination $archive
    }
    throw
  }

  Remove-ReleaseChild $previousPublish
  Remove-ReleaseChild $previousArchive

  $files = Get-ChildItem -LiteralPath $publishDirectory -File -Recurse
  $totalBytes = ($files | Measure-Object -Property Length -Sum).Sum
  $archiveHash = Get-Sha256Hex $archive
  Write-Host "Windows x64 package created: $publishDirectory"
  Write-Host "Archive created: $archive"
  Write-Host ("Files: " + $files.Count + "; bytes: " + $totalBytes)
  Write-Host ("Archive SHA256: " + $archiveHash)
}
finally {
  # 临时目录永远是 release 下经路径校验的子项；不触及当前或上一次正式发行物。
  if (Test-Path -LiteralPath $temporaryRoot) { Remove-ReleaseChild $temporaryRoot }
  if (Test-Path -LiteralPath $temporaryArchive) { Remove-ReleaseChild $temporaryArchive }
}
