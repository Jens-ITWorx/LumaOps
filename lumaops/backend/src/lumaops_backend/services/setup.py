"""Read-only first-run diagnostics and setup completion state."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from ..config import Settings
from ..connectors.registry import ConnectorRegistry
from ..database import Database, utc_now
from ..repository import row_to_dict


class SetupService:
    def __init__(self, settings: Settings, database: Database, registry: ConnectorRegistry) -> None:
        self.settings = settings
        self.database = database
        self.registry = registry

    def state(self) -> dict[str, Any]:
        with self.database.connection() as conn:
            return (
                row_to_dict(conn.execute("SELECT * FROM setup_state WHERE singleton=1").fetchone())
                or {}
            )

    async def inspect(self, include_network: bool = False) -> dict[str, Any]:
        del include_network
        paths = [
            self.settings.config_dir,
            self.settings.openrgb_config_dir,
            self.settings.data_dir,
            self.settings.logs_dir,
        ]
        storage = [self._path_status(path) for path in paths]
        usb = self._device_nodes(Path("/dev/bus/usb"), "*")
        i2c = self._device_nodes(Path("/dev"), "i2c-*")
        serial = self._device_nodes(Path("/dev"), "ttyUSB*") + self._device_nodes(
            Path("/dev"), "ttyACM*"
        )
        connector_health = {
            key: value.model_dump(mode="json")
            for key, value in (await self.registry.health()).items()
        }
        openrgb = next(
            (value for key, value in connector_health.items() if key.startswith("openrgb")), None
        )
        recovery: list[dict[str, str]] = []
        if any(not item["writable"] for item in storage):
            recovery.append(
                {
                    "area": "storage",
                    "message": "Controleer de Unraid appdata-mounts en UID/GID-rechten voor /config, /data en /logs.",
                }
            )
        if not usb:
            recovery.append(
                {
                    "area": "usb",
                    "message": "Map /dev/bus/usb in de container en controleer host-udev/hidraw-permissies.",
                }
            )
        if not i2c:
            recovery.append(
                {
                    "area": "i2c",
                    "message": "Laad i2c-dev plus de chipsetdriver op Unraid en map alleen de benodigde /dev/i2c-* nodes.",
                }
            )
        if openrgb and not openrgb["connected"]:
            recovery.append(
                {
                    "area": "sdk",
                    "message": "Controleer openrgb.log en bevestig dat OpenRGB op 127.0.0.1:6742 gestart is.",
                }
            )
        report = {
            "storage": storage,
            "openrgb": openrgb,
            "connectors": connector_health,
            "usb_devices": usb,
            "i2c_devices": i2c,
            "serial_devices": serial,
            "recovery": recovery,
            "checked_at": utc_now(),
        }
        with self.database.connection() as conn:
            conn.execute(
                "UPDATE setup_state SET current_step='review', report_json=?, updated_at=? WHERE singleton=1",
                (__import__("json").dumps(report, separators=(",", ":")), utc_now()),
            )
        return report

    def complete(self, appdata_confirmed: bool, backup_location_confirmed: bool) -> dict[str, Any]:
        if not appdata_confirmed or not backup_location_confirmed:
            raise ValueError("Bevestig zowel appdata als back-uplocatie om setup af te ronden")
        now = utc_now()
        with self.database.connection() as conn:
            conn.execute(
                "UPDATE setup_state SET completed=1, current_step='complete', completed_at=?, updated_at=? "
                "WHERE singleton=1",
                (now, now),
            )
        return self.state()

    @staticmethod
    def _path_status(path: Path) -> dict[str, Any]:
        path.mkdir(parents=True, exist_ok=True)
        return {
            "path": str(path),
            "exists": path.exists(),
            "readable": os.access(path, os.R_OK),
            "writable": os.access(path, os.W_OK),
        }

    @staticmethod
    def _device_nodes(root: Path, pattern: str) -> list[dict[str, Any]]:
        if not root.exists():
            return []
        return [
            {
                "path": str(path),
                "readable": os.access(path, os.R_OK),
                "writable": os.access(path, os.W_OK),
            }
            for path in sorted(root.glob(pattern))[:4096]
            if path.is_file() or path.is_char_device()
        ]
