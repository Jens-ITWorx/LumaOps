#requires -Version 5

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "[ERROR] docker command not found in PATH."
    Write-Host "[HINT] Run this on een host met Docker geïnstalleerd en beschikbaar."
    exit 1
}

Write-Host "[INFO] Pull latest compose image/build context and recreate service"
docker compose down
docker compose build --pull --no-cache
docker compose up -d --force-recreate --remove-orphans
docker compose ps
