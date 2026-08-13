[CmdletBinding(SupportsShouldProcess)]
param()

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$installRoot = Join-Path $env:LOCALAPPDATA "NihongoCoachController"
$controllerScript = Join-Path $installRoot "NihongoCoachController.ps1"
$powerShellExe = (Get-Command powershell.exe -ErrorAction Stop).Source
$codexHomePath = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $env:USERPROFILE ".codex" }
$rulesPath = Join-Path (Join-Path $codexHomePath "rules") "nihongo-coach-commute.rules"

if (Test-Path -LiteralPath $controllerScript) {
    & $powerShellExe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $controllerScript abort *> $null
    & $powerShellExe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $controllerScript release *> $null
}

if ($PSCmdlet.ShouldProcess($installRoot, "Remove Nihongo Coach controller")) {
    if (Test-Path -LiteralPath $installRoot) {
        $resolvedInstall = (Resolve-Path -LiteralPath $installRoot).Path
        $expectedParent = (Resolve-Path -LiteralPath $env:LOCALAPPDATA).Path
        if (-not $resolvedInstall.StartsWith($expectedParent, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "Refusing to remove unexpected path: $resolvedInstall"
        }
        Remove-Item -LiteralPath $resolvedInstall -Recurse -Force
    }
    if (Test-Path -LiteralPath $rulesPath) {
        Remove-Item -LiteralPath $rulesPath -Force
    }
}

[ordered]@{
    RemovedController = -not (Test-Path -LiteralPath $installRoot)
    RemovedRules = -not (Test-Path -LiteralPath $rulesPath)
    RestartCodexRequired = $true
} | ConvertTo-Json
