$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$Node = "C:\Program Files\nodejs\node.exe"
$Npm = "C:\Program Files\nodejs\npm.cmd"
$Vinext = Join-Path $ProjectRoot "node_modules\vinext\dist\cli.js"
$VinextPatch = Join-Path $ProjectRoot "scripts\patch-vinext-windows-static-cache.mjs"
$BuildArtifact = Join-Path $ProjectRoot "dist\server\index.js"
$Database = Join-Path $ProjectRoot "coach\data\nihongo-coach.db"
$Migration = Join-Path $ProjectRoot "coach\data\migrate.mjs"
$RuntimeDir = Join-Path $ProjectRoot ".runtime"
$ApiPidPath = Join-Path $RuntimeDir "api-server.pid"
$WebPidPath = Join-Path $RuntimeDir "web-server.pid"

New-Item -ItemType Directory -Path $RuntimeDir -Force | Out-Null

function Write-Step([string]$Message) {
  Write-Host ("[JP N3 EDU] {0}" -f $Message)
}

function Test-ApiReady {
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:4174/api/health" -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200 -and $response.Content.Contains("JP_N3_EDU")
  } catch { return $false }
}

function Test-WebReady {
  try {
    $page = Invoke-WebRequest -Uri "http://127.0.0.1:3000" -UseBasicParsing -TimeoutSec 3
    if ($page.StatusCode -ne 200 -or -not $page.Content.Contains("JP N3 EDU")) { return $false }

    $assetUrls = [regex]::Matches($page.Content, '(?:src|href)="(/[^"]+)"') |
      ForEach-Object { $_.Groups[1].Value } |
      Sort-Object -Unique
    if ($assetUrls.Count -lt 2) { return $false }

    foreach ($assetUrl in $assetUrls) {
      $headers = if ($assetUrl.EndsWith(".css")) { @{ Accept = "text/css,*/*;q=0.1" } } else { @{ Accept = "*/*" } }
      $asset = Invoke-WebRequest -Uri ("http://127.0.0.1:3000" + $assetUrl) -Headers $headers -UseBasicParsing -TimeoutSec 3
      if ($asset.StatusCode -ne 200) { return $false }
      $contentType = [string]$asset.Headers["Content-Type"]
      if ($assetUrl.EndsWith(".css") -and -not $contentType.Contains("text/css")) { return $false }
      if ($assetUrl.EndsWith(".js") -and -not $contentType.Contains("javascript")) { return $false }
    }
    return $true
  } catch { return $false }
}

function Stop-TrackedProcess([string]$PidPath, [string]$ExpectedCommand) {
  if (-not (Test-Path -LiteralPath $PidPath)) { return }
  $storedPid = 0
  [void][int]::TryParse((Get-Content -LiteralPath $PidPath -Raw).Trim(), [ref]$storedPid)
  if ($storedPid -gt 0) {
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$storedPid" -ErrorAction SilentlyContinue
    if ($processInfo -and $processInfo.Name -eq "node.exe" -and [string]$processInfo.CommandLine -match $ExpectedCommand) {
      Stop-Process -Id $storedPid -Force -ErrorAction SilentlyContinue
    }
  }
  Remove-Item -LiteralPath $PidPath -Force -ErrorAction SilentlyContinue
}

function Stop-StaleWebServer {
  $connection = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $connection) {
    Stop-TrackedProcess $WebPidPath "vinext.*(dev|start)"
    return
  }

  try {
    $page = Invoke-WebRequest -Uri "http://127.0.0.1:3000" -UseBasicParsing -TimeoutSec 2
    if (-not $page.Content.Contains("JP N3 EDU")) { throw "unknown" }
  } catch {
    throw "포트 3000을 다른 프로그램이 사용 중이거나 JP N3 EDU로 확인할 수 없습니다."
  }

  $process = Get-Process -Id $connection.OwningProcess -ErrorAction Stop
  if ($process.ProcessName -ne "node") { throw "포트 3000의 프로그램이 Node.js가 아니어서 중단했습니다." }
  Stop-Process -Id $connection.OwningProcess -Force
  Remove-Item -LiteralPath $WebPidPath -Force -ErrorAction SilentlyContinue

  $deadline = (Get-Date).AddSeconds(10)
  while ((Get-Date) -lt $deadline) {
    if (-not (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) { return }
    Start-Sleep -Milliseconds 200
  }
  throw "기존 웹 서버가 종료되지 않았습니다."
}

function Test-BuildFresh {
  if (-not (Test-Path -LiteralPath $BuildArtifact)) { return $false }
  $builtAt = (Get-Item -LiteralPath $BuildArtifact).LastWriteTimeUtc
  $inputFiles = @(
    Get-ChildItem (Join-Path $ProjectRoot "app") -Recurse -File -ErrorAction SilentlyContinue
    Get-ChildItem (Join-Path $ProjectRoot "public") -Recurse -File -ErrorAction SilentlyContinue
    Get-Item (Join-Path $ProjectRoot "package.json"), (Join-Path $ProjectRoot "package-lock.json"),
      (Join-Path $ProjectRoot "vite.config.ts"), (Join-Path $ProjectRoot "next.config.ts") -ErrorAction SilentlyContinue
  )
  return -not ($inputFiles | Where-Object { $_.LastWriteTimeUtc -gt $builtAt } | Select-Object -First 1)
}

if (-not (Test-Path -LiteralPath $Node) -or -not (Test-Path -LiteralPath $Npm)) {
  throw "Node.js 22 이상이 필요합니다. https://nodejs.org 에서 설치해 주세요."
}

if (-not (Test-Path -LiteralPath $Vinext)) {
  Write-Step "Installing required packages for the first run."
  & $Npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $Vinext)) {
    throw "필수 패키지 설치에 실패했습니다. 인터넷 연결을 확인해 주세요."
  }
}

& $Node $VinextPatch
if ($LASTEXITCODE -ne 0) { throw "Windows 실행 호환 패치를 적용하지 못했습니다." }

if (-not (Test-Path -LiteralPath $Database)) {
  Write-Step "Creating a new local curriculum database."
  & $Node $Migration --db $Database
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $Database)) {
    throw "초기 교재 데이터베이스 생성에 실패했습니다."
  }
}

if (Test-ApiReady) {
  Write-Step "Data server is already running."
} else {
  Write-Step "Starting the data server."
  Stop-TrackedProcess $ApiPidPath "server[\\/]index\.mjs"
  $apiProcess = Start-Process -FilePath $Node -ArgumentList "server\index.mjs" -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput "$ProjectRoot\api-server.log" -RedirectStandardError "$ProjectRoot\api-server-error.log" -PassThru
  Set-Content -LiteralPath $ApiPidPath -Value $apiProcess.Id -Encoding ascii
}

if (Test-WebReady) {
  Write-Step "Study page is already running."
} else {
  Stop-StaleWebServer
  if (-not (Test-BuildFresh)) {
    Write-Step "Building the updated study page. Please wait."
    & $Node $Vinext build
    if ($LASTEXITCODE -ne 0) { throw "학습 화면 준비에 실패했습니다." }
  }
  Write-Step "Starting the study page server."
  $webProcess = Start-Process -FilePath $Node -ArgumentList $Vinext,"start","--hostname","127.0.0.1","--port","3000" -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput "$ProjectRoot\web-server.log" -RedirectStandardError "$ProjectRoot\web-server-error.log" -PassThru
  Set-Content -LiteralPath $WebPidPath -Value $webProcess.Id -Encoding ascii
}

Write-Step "Checking the local servers."
$deadline = (Get-Date).AddSeconds(45)
while ((Get-Date) -lt $deadline) {
  if ((Test-ApiReady) -and (Test-WebReady)) {
    Write-Step "Ready. Opening the browser."
    Start-Process "http://127.0.0.1:3000"
    exit 0
  }
  Start-Sleep -Milliseconds 500
}

$webError = if (Test-Path "$ProjectRoot\web-server-error.log") { (Get-Content "$ProjectRoot\web-server-error.log" -Tail 8 -ErrorAction SilentlyContinue) -join "`n" } else { "" }
if ($webError) { Write-Host $webError -ForegroundColor Red }
throw "45초 안에 학습 화면이 준비되지 않았습니다. web-server-error.log를 확인해 주세요."
