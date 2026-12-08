"""LumaOps scene persistence, capture, apply, and compensating rollback."""

from __future__ import annotations

import json
import uuid
from typing import Any

from ..connectors.base import DeviceState
from ..database import Database, utc_now
from ..errors import NotFoundError
from ..repository import row_to_dict
from ..schemas import SceneCreate, SceneItemInput
from .commands import CommandService
from .inventory import InventoryService
from .resources import ResourceService


class SceneService:
    def __init__(
        self,
        database: Database,
        commands: CommandService,
        inventory: InventoryService,
        resources: ResourceService,
    ) -> None:
        self.database = database
        self.commands = commands
        self.inventory = inventory
        self.resources = resources

    def create(self, data: SceneCreate) -> dict[str, Any]:
        identifier = str(uuid.uuid4())
        now = utc_now()
        with self.database.transaction() as conn:
            conn.execute(
                "INSERT INTO scenes(id, name, description, favorite, version, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, 1, ?, ?)",
                (identifier, data.name, data.description, int(data.favorite), now, now),
            )
            self._replace_items(conn, identifier, data.items)
        return self.get(identifier)

    def update(self, identifier: str, data: SceneCreate) -> dict[str, Any]:
        with self.database.transaction() as conn:
            cursor = conn.execute(
                "UPDATE scenes SET name=?, description=?, favorite=?, version=version+1, updated_at=? "
                "WHERE id=? AND deleted_at IS NULL",
                (data.name, data.description, int(data.favorite), utc_now(), identifier),
            )
            if not cursor.rowcount:
                raise NotFoundError("Scène", identifier)
            self._replace_items(conn, identifier, data.items)
        return self.get(identifier)

    def _replace_items(self, conn: Any, scene_id: str, items: list[SceneItemInput]) -> None:
        conn.execute("DELETE FROM scene_items WHERE scene_id=?", (scene_id,))
        for item in items:
            conn.execute(
                "INSERT INTO scene_items(id, scene_id, target_type, target_id, state_json, required, sort_order) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    str(uuid.uuid4()),
                    scene_id,
                    item.target_type,
                    item.target_id,
                    json.dumps(
                        item.state.model_dump(mode="json", exclude_none=True), separators=(",", ":")
                    ),
                    int(item.required),
                    item.sort_order,
                ),
            )

    def list_scenes(self, limit: int = 100, offset: int = 0) -> tuple[list[dict[str, Any]], int]:
        with self.database.connection() as conn:
            total = conn.execute("SELECT COUNT(*) FROM scenes WHERE deleted_at IS NULL").fetchone()[
                0
            ]
            rows = conn.execute(
                "SELECT s.*, COUNT(i.id) AS item_count FROM scenes s LEFT JOIN scene_items i ON i.scene_id=s.id "
                "WHERE s.deleted_at IS NULL GROUP BY s.id ORDER BY s.favorite DESC, s.name COLLATE NOCASE "
                "LIMIT ? OFFSET ?",
                (limit, offset),
            ).fetchall()
        return [row_to_dict(row) or {} for row in rows], total

    def get(self, identifier: str) -> dict[str, Any]:
        with self.database.connection() as conn:
            row = conn.execute(
                "SELECT * FROM scenes WHERE id=? AND deleted_at IS NULL", (identifier,)
            ).fetchone()
            item_rows = conn.execute(
                "SELECT * FROM scene_items WHERE scene_id=? ORDER BY sort_order", (identifier,)
            ).fetchall()
        scene = row_to_dict(row)
        if scene is None:
            raise NotFoundError("Scène", identifier)
        scene["items"] = [row_to_dict(item) or {} for item in item_rows]
        return scene

    def delete(self, identifier: str) -> None:
        with self.database.connection() as conn:
            cursor = conn.execute(
                "UPDATE scenes SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL",
                (utc_now(), utc_now(), identifier),
            )
            if not cursor.rowcount:
                raise NotFoundError("Scène", identifier)

    def capture(self, name: str, device_ids: list[str] | None = None) -> dict[str, Any]:
        devices, _ = self.inventory.list_devices(limit=4096, online=True, include_hidden=False)
        selected: set[str] = set(device_ids or [])
        items = [
            SceneItemInput(
                target_type="device",
                target_id=device["id"],
                state=DeviceState.model_validate(device["state"]),
                required=True,
                sort_order=index,
            )
            for index, device in enumerate(devices)
            if not selected or device["id"] in selected
        ]
        return self.create(SceneCreate(name=name, items=items))

    def duplicate(self, identifier: str, name: str | None = None) -> dict[str, Any]:
        source = self.get(identifier)
        items = [SceneItemInput.model_validate(item) for item in source["items"]]
        return self.create(
            SceneCreate(
                name=name or f"{source['name']} (kopie)",
                description=source.get("description"),
                favorite=False,
                items=items,
            )
        )

    async def apply(self, identifier: str, rollback_on_failure: bool = True) -> dict[str, Any]:
        scene = self.get(identifier)
        plan = self._resolve_items(scene["items"])
        applied: list[dict[str, Any]] = []
        failed: list[dict[str, Any]] = []
        skipped: list[dict[str, Any]] = []
        prior: dict[str, DeviceState] = {}
        for item in plan:
            device_id = item["device_id"]
            device = self.inventory.get_device(device_id)
            if device["exclude_global"]:
                skipped.append({"device_id": device_id, "reason": "excluded"})
                continue
            try:
                prior[device_id] = DeviceState.model_validate(device["state"])
                result = await self.commands.execute_device(device_id, item["state"])
                applied.append(result)
            except Exception as exc:
                failed.append({"device_id": device_id, "error": str(exc)})
                if item["required"]:
                    break
        rolled_back: list[dict[str, Any]] = []
        if failed and rollback_on_failure:
            for result in reversed(applied):
                device_id = result["device_id"]
                try:
                    rollback = await self.commands.execute_device(device_id, prior[device_id])
                    rolled_back.append({"device_id": device_id, "status": rollback["status"]})
                except Exception as exc:
                    rolled_back.append(
                        {"device_id": device_id, "status": "failed", "error": str(exc)}
                    )
        if not failed:
            with self.database.connection() as conn:
                conn.execute(
                    "UPDATE scenes SET last_applied_at=?, updated_at=? WHERE id=?",
                    (utc_now(), utc_now(), identifier),
                )
        return {
            "scene_id": identifier,
            "status": "failed" if failed else "succeeded",
            "applied": applied,
            "failed": failed,
            "skipped": skipped,
            "rolled_back": rolled_back,
        }

    def preview(self, identifier: str) -> dict[str, Any]:
        scene = self.get(identifier)
        plan = self._resolve_items(scene["items"])
        return {
            "scene_id": identifier,
            "device_count": len({item["device_id"] for item in plan}),
            "commands": [
                {
                    "device_id": item["device_id"],
                    "required": item["required"],
                    "state": item["state"].model_dump(mode="json", exclude_none=True),
                }
                for item in plan
            ],
        }

    def _resolve_items(self, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        plan: dict[str, dict[str, Any]] = {}
        for item in items:
            state = DeviceState.model_validate(item["state"])
            if item["target_type"] == "device":
                plan[item["target_id"]] = {
                    "device_id": item["target_id"],
                    "state": state,
                    "required": item["required"],
                }
            elif item["target_type"] == "group":
                group = self.resources.get_group(item["target_id"])
                for device in group["devices"]:
                    if not device["excluded"]:
                        plan[device["id"]] = {
                            "device_id": device["id"],
                            "state": state,
                            "required": item["required"],
                        }
        return list(plan.values())
