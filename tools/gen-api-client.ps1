<#
.SYNOPSIS
  Downloads the OpenAPI document of the running PeopleHub API and regenerates the web client types.
.DESCRIPTION
  1. GET <ApiUrl>/openapi/v1.json  ->  web/openapi.json
  2. npm run gen:api (web/)         ->  web/src/api/schema.d.ts
  Start the API first:  dotnet run --project src/PeopleHub.Api --launch-profile https
  Local only: it never talks to Azure or SharePoint. Windows PowerShell 5.1 compatible.
.PARAMETER ApiUrl
  Base URL of the running API (default http://localhost:5180).
#>
[CmdletBinding()]
param(
    [string]$ApiUrl = 'http://localhost:5180'
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$web = Join-Path $repo 'web'
$target = Join-Path $web 'openapi.json'
$uri = ($ApiUrl.TrimEnd('/')) + '/openapi/v1.json'

Write-Host "Downloading $uri"
try {
    $json = (Invoke-WebRequest -Uri $uri -UseBasicParsing -TimeoutSec 120).Content
}
catch {
    throw "Could not reach $uri. Is the API running? ($($_.Exception.Message))"
}

# Validate before overwriting the checked-in document
$null = $json | ConvertFrom-Json
[System.IO.File]::WriteAllText($target, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Saved $target"

Push-Location $web
try {
    npm run gen:api
    if ($LASTEXITCODE -ne 0) { throw "npm run gen:api failed with exit code $LASTEXITCODE" }
}
finally {
    Pop-Location
}
Write-Host 'Done. Run "npm run build" in web/ to see any type-breaking API change.'
