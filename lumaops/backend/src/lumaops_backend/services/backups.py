"""Managed backup listing, creation, and guarded restore."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ..database import Database


class BackupService:
    def __init__(self, database: Database) -> None:
        self.database = database

    def list(self) -> list[dict[str, Any]]:
        return [
            {
                "name": path.name,
                "size": path.stat().st_size,
                "modified_at": path.stat().st_mtime,
            }
            for path in sorted(self.database.backup_dir.glob("*.db"), reverse=True)
            if path.is_file()
        ]

    def create(self) -> dict[str, Any]:
        path = self.database.backup("manual")
        return {"name": path.name, "size": path.stat().st_size}

    def restore(self, name: str) -> dict[str, Any]:
        if Path(name).name != name:
            raise ValueError("Ongeldige back-upnaam")
        safety = self.database.restore(self.database.backup_dir / name)
        return {"status": "restored", "safety_backup": safety.name}
