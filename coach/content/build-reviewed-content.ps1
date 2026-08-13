$ErrorActionPreference = "Stop"

$contentRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent (Split-Path -Parent $contentRoot)
$python = Join-Path $contentRoot "vendor/.venv-translate/Scripts/python.exe"

if (-not (Test-Path -LiteralPath $python)) {
    throw "Build-time Python environment was not found: $python"
}

function Invoke-ContentStep {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [Parameter(Mandatory = $true)][string]$Program,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )

    Write-Host "[JP_N3_EDU] $Label"
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed with exit code $LASTEXITCODE"
    }
}

Push-Location $projectRoot
try {
    Invoke-ContentStep "Generate fixed 100-day candidates" "node" @("coach/content/generate-full-curriculum.mjs")
    Invoke-ContentStep "Attach Korean dictionary and parallel examples" $python @("coach/content/enrich-generated-content.py")
    Invoke-ContentStep "Run semantic review and manual overrides" $python @("coach/content/semantic-audit-content.py")
    Invoke-ContentStep "Enrich and validate kanji meanings" $python @("coach/content/enrich-kanji-content.py")
    Invoke-ContentStep "Build web modules" "node" @("coach/content/build-full-content-modules.mjs")
    Invoke-ContentStep "Build Japanese ruby layouts" "node" @("coach/content/build-vocabulary-reading-layouts.mjs")
    Invoke-ContentStep "Audit counts, duplicates, readings, and assessment modes" "node" @("coach/content/full-content-audit.mjs")
}
finally {
    Pop-Location
}
