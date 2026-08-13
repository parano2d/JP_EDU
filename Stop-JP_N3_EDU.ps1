$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $ProjectRoot ".runtime"

function Stop-VerifiedPort([int]$Port, [string]$CheckUrl, [string]$ExpectedText) {
  $connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $connection) { return }
  try {
    $response = Invoke-WebRequest -Uri $CheckUrl -UseBasicParsing -TimeoutSec 2
    if (-not $response.Content.Contains($ExpectedText)) { throw "unknown" }
  } catch {
    throw "포트 $Port 의 프로그램을 JP N3 EDU로 안전하게 식별하지 못해 종료하지 않았습니다."
  }
  $process = Get-Process -Id $connection.OwningProcess -ErrorAction Stop
  if ($process.ProcessName -ne "node") { throw "포트 $Port 의 프로세스가 Node.js가 아니므로 종료하지 않았습니다." }
  Stop-Process -Id $connection.OwningProcess -Force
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

Stop-VerifiedPort -Port 4174 -CheckUrl "http://127.0.0.1:4174/api/health" -ExpectedText "JP_N3_EDU"
Stop-VerifiedPort -Port 3000 -CheckUrl "http://127.0.0.1:3000" -ExpectedText "JP N3 EDU"
Stop-TrackedProcess (Join-Path $RuntimeDir "api-server.pid") "server[\\/]index\.mjs"
Stop-TrackedProcess (Join-Path $RuntimeDir "web-server.pid") "vinext.*(dev|start)"
Write-Host "JP N3 EDU 로컬 서버를 종료했습니다."
