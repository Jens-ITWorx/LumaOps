"""Aggregated system health without making hardware a liveness dependency."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from ..config import Settings
from ..connectors.base import HealthStatus
from ..connectors.registry import ConnectorRegistry
from ..database import Database, utc_now


class HealthService:
    def __init__(self, settings: Settings, database: Database, registry: ConnectorRegistry) -> None:
        self.settings = settings
        self.database = database
        self.registry = registry

    async def detailed(self) -> dict[str, Any]:
        connectors = await self.registry.health()
        components: dict[str, dict[str, Any]] = {
            "database": {
                "status": "healthy" if self.database.ping() else "unhealthy",
                "message": "SQLite is bereikbaar."
                if self.database.ping()
                else "SQLite is niet bereikbaar.",
            },
            "storage": self._storage_health(),
            "openrgb_process": self._process_health(),
        }
        components.update(
            {
                connector_id: health.model_dump(mode="json")
                for connector_id, health in connectors.items()
            }
        )
        statuses = {component["status"] for component in components.values()}
        if "unhealthy" in statuses:
            aggregate = (
                "unhealthy" if components["database"]["status"] == "unhealthy" else "degraded"
            )
        elif "degraded" in statuses or "unknown" in statuses:
            aggregate = "degraded"
        else:
            aggregate = "healthy"
        return {
            "status": aggregate,
            "components": components,
            "checked_at": utc_now(),
        }

    def ready(self) -> bool:
        return self.database.ping()

    def _storage_health(self) -> dict[str, Any]:
        paths = [self.settings.config_dir, self.settings.data_dir, self.settings.logs_dir]
        failures = [
            str(path) for path in paths if not path.exists() or not os.access(path, os.W_OK)
        ]
        return {
            "status": "degraded" if failures else "healthy",
            "message": "Persistente opslag is schrijfbaar."
            if not failures
            else "Niet alle opslagpaden zijn schrijfbaar.",
            "details": {"failed_paths": failures},
        }

    @staticmethod
    def _process_health() -> dict[str, Any]:
        pid_file = Path("/run/lumaops/openrgb.pid")
        if not pid_file.exists():
            return {
                "status": "unknown",
                "message": "Geen supervisor-PID-bestand beschikbaar.",
            }
        try:
            pid = int(pid_file.read_text(encoding="ascii").strip())
            os.kill(pid, 0)
            return {
                "status": "healthy",
                "message": "OpenRGB-proces draait.",
                "details": {"pid": pid},
            }
        except (OSError, ValueError):
            return {"status": "unhealthy", "message": "OpenRGB-proces draait niet."}


def connector_health_status(value: str) -> HealthStatus:
    try:
        return HealthStatus(value)
    except ValueError:
        return HealthStatus.UNKNOWN
