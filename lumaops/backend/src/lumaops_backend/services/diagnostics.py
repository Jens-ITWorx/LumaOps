"""Allowlisted and redacted diagnostic bundle generation."""

from __future__ import annotations

import io
import json
import platform
import zipfile
from typing import Any

from ..config import Settings
from ..database import Database, utc_now
from ..repository import row_to_dict
from .health import HealthService
from .inventory import InventoryService


class DiagnosticsService:
    def __init__(
        self,
        settings: Settings,
        database: Database,
        health: HealthService,
        inventory: InventoryService,
    ) -> None:
        self.settings = settings
        self.database = database
        self.health = health
        self.inventory = inventory

    async def build(self) -> bytes:
        health = await self.health.detailed()
        devices, _ = self.inventory.list_devices(limit=4096, include_hidden=True)
        sanitized_devices = [
            {
                "id": device["id"],
                "source": device["source"],
                "vendor": device["vendor"],
                "model": device["model"],
                "online": device["online"],
                "capabilities": device["capabilities"],
                "error_status": device["error_status"],
            }
            for device in devices
        ]
        with self.database.connection() as conn:
            error_rows = conn.execute(
                "SELECT id, category, severity, title, message, created_at FROM activity "
                "WHERE severity IN ('warning', 'error') ORDER BY created_at DESC LIMIT 100"
            ).fetchall()
            migration_rows = conn.execute(
                "SELECT version, applied_at FROM schema_migrations ORDER BY version"
            ).fetchall()
        info: dict[str, Any] = {
            "generated_at": utc_now(),
            "lumaops_version": self.settings.app_version,
            "openrgb_required_version": "1.0rc3",
            "sdk_protocol": 5,
            "python": platform.python_version(),
            "platform": platform.platform(),
            "environment": self.settings.environment,
            "features": {
                "network_discovery": self.settings.enable_network_discovery,
                "wled": self.settings.enable_wled,
                "home_assistant": self.settings.enable_home_assistant,
            },
        }
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            self._json(archive, "system.json", info)
            self._json(archive, "health.json", health)
            self._json(archive, "devices-redacted.json", sanitized_devices)
            self._json(archive, "recent-errors.json", [row_to_dict(row) for row in error_rows])
            self._json(archive, "migrations.json", [dict(row) for row in migration_rows])
            archive.writestr(
                "README.txt",
                "LumaOps diagnostic bundle. Secrets, raw environment variables, database files, "
                "cookies, tokens, IP addresses and device serial numbers are deliberately excluded.\n",
            )
        return output.getvalue()

    @staticmethod
    def _json(archive: zipfile.ZipFile, name: str, value: Any) -> None:
        archive.writestr(name, json.dumps(value, ensure_ascii=False, indent=2, default=str))
