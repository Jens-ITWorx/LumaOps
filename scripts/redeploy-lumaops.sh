#!/usr/bin/env bash

set -euo pipefail

if ! command -v docker >/dev/null 2>&1; then
  echo "[ERROR] docker command not found in PATH."
  echo "[HINT] Run this on een host met Docker geïnstalleerd en beschikbaar."
  exit 1
fi

echo "[INFO] Pull latest compose image/build context and recreate service"
docker compose down
docker compose build --pull --no-cache
docker compose up -d --force-recreate --remove-orphans
docker compose ps
