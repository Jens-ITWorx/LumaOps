"""Stable device identity reconciliation and inventory queries."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from ..connectors.base import ConnectorDevice
from ..connectors.registry import ConnectorRegistry
from ..database import Database, utc_now
from ..errors import NotFoundError
from ..events import EventBus
from ..repository import row_to_dict
from ..schemas import DevicePatch

LOGGER = logging.getLogger(__name__)
ReconcileCallback = Callable[[str], Awaitable[dict[str, Any]]]
GROUPED_DEVICE_TYPES = frozenset({"dram"})


class InventoryService:
    def __init__(self, database: Database, registry: ConnectorRegistry, events: EventBus) -> None:
        self.database = database
        self.registry = registry
        self.events = events
        self._sync_lock = asyncio.Lock()
        self._reconcile_callback: ReconcileCallback | None = None
        for connector in registry.all():
            connector.set_inventory_callback(self.sync_connector)

    def set_reconcile_callback(self, callback: ReconcileCallback | None) -> None:
        self._reconcile_callback = callback

    async def initialize(self) -> None:
        now = utc_now()
        with self.database.connection() as conn:
            for connector in self.registry.all():
                conn.execute(
                    "INSERT INTO connectors(id, kind, name, enabled, config_json, created_at, updated_at) "
                    "VALUES (?, ?, ?, 1, '{}', ?, ?) ON CONFLICT(id) DO UPDATE SET "
                    "kind=excluded.kind, updated_at=excluded.updated_at, deleted_at=NULL",
                    (connector.id, connector.kind, connector.id, now, now),
                )

    async def sync_all(self) -> dict[str, Any]:
        results: dict[str, Any] = {}
        for connector in self.registry.all():
            try:
                results[connector.id] = await self.sync_connector(connector.id)
            except Exception as exc:
                LOGGER.warning("Inventory sync failed for %s: %s", connector.id, exc)
                results[connector.id] = {"status": "failed", "error": str(exc)}
        return results

    async def sync_connector(self, connector_id: str, *, reconcile: bool = True) -> dict[str, Any]:
        async with self._sync_lock:
            connector = self.registry.get(connector_id)
            devices = await connector.inventory()
            now = utc_now()
            seen: set[str] = set()
            with self.database.transaction() as conn:
                conn.execute(
                    "UPDATE devices SET online=0, updated_at=? WHERE connector_id=? AND deleted_at IS NULL",
                    (now, connector_id),
                )
                for device in devices:
                    device_id = self._upsert(conn, connector_id, device, now)
                    seen.add(device_id)
                conn.execute(
                    "UPDATE connectors SET health='healthy', last_error=NULL, last_seen_at=?, updated_at=? WHERE id=?",
                    (now, now, connector_id),
                )
            await self.events.publish(
                "inventory.updated", {"connector_id": connector_id, "device_count": len(seen)}
            )
            reconciliation: dict[str, Any] = {"status": "disabled"}
            if reconcile and self._reconcile_callback:
                try:
                    reconciliation = await self._reconcile_callback(connector_id)
                except Exception as exc:
                    LOGGER.exception("Desired state reconciliation failed for %s", connector_id)
                    reconciliation = {"status": "failed", "error": str(exc)}
            return {
                "status": "completed",
                "connector_id": connector_id,
                "device_count": len(seen),
                "reconciliation": reconciliation,
            }

    def _upsert(self, conn: Any, connector_id: str, device: ConnectorDevice, now: str) -> str:
        row = conn.execute(
            "SELECT id FROM devices WHERE connector_id=? AND fingerprint=? AND deleted_at IS NULL",
            (connector_id, device.fingerprint),
        ).fetchone()
        if row is None:
            row = conn.execute(
                "SELECT d.id FROM devices d JOIN device_identities i ON i.device_id=d.id "
                "WHERE d.connector_id=? AND i.kind='external_id' AND i.value=? AND d.deleted_at IS NULL",
                (connector_id, device.external_id),
            ).fetchone()
        device_id = row["id"] if row else str(uuid.uuid4())
        payload = (
            device_id,
            connector_id,
            device.external_id,
            device.fingerprint,
            device.source,
            device.device_type,
            device.name,
            device.vendor,
            device.model,
            device.serial,
            device.location,
            device.ip_address,
            device.firmware_version,
            device.controller_index,
            json.dumps(device.capabilities.model_dump(mode="json"), separators=(",", ":")),
            json.dumps(device.state.model_dump(mode="json"), separators=(",", ":")),
            json.dumps(device.zones, separators=(",", ":")),
            json.dumps(device.modes, separators=(",", ":")),
            json.dumps(device.metadata, separators=(",", ":")),
            device.led_count,
            int(device.online),
            int(device.experimental),
            now,
            now,
            now,
        )
        conn.execute(
            "INSERT INTO devices(id, connector_id, external_id, fingerprint, source, device_type, name, vendor, model, "
            "serial, location, ip_address, firmware_version, controller_index, capabilities_json, state_json, "
            "zones_json, modes_json, metadata_json, led_count, online, experimental, last_detected_at, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET external_id=excluded.external_id, fingerprint=excluded.fingerprint, "
            "source=excluded.source, device_type=excluded.device_type, name=excluded.name, vendor=excluded.vendor, model=excluded.model, "
            "serial=excluded.serial, location=excluded.location, ip_address=excluded.ip_address, "
            "firmware_version=excluded.firmware_version, controller_index=excluded.controller_index, "
            "capabilities_json=excluded.capabilities_json, state_json=excluded.state_json, "
            "zones_json=excluded.zones_json, modes_json=excluded.modes_json, metadata_json=excluded.metadata_json, led_count=excluded.led_count, "
            "online=excluded.online, experimental=excluded.experimental, last_detected_at=excluded.last_detected_at, "
            "updated_at=excluded.updated_at, deleted_at=NULL",
            payload,
        )
        identities = {
            "external_id": device.external_id,
            "fingerprint": device.fingerprint,
            "serial": device.serial,
            "location": device.location,
        }
        for kind, value in identities.items():
            if value:
                conn.execute(
                    "INSERT INTO device_identities(device_id, kind, value, first_seen_at, last_seen_at) "
                    "VALUES (?, ?, ?, ?, ?) ON CONFLICT(device_id, kind, value) DO UPDATE SET "
                    "last_seen_at=excluded.last_seen_at",
                    (device_id, kind, value, now, now),
                )
        return device_id

    def list_devices(
        self,
        *,
        limit: int = 100,
        offset: int = 0,
        online: bool | None = None,
        room_id: str | None = None,
        source: str | None = None,
        include_hidden: bool = False,
        sort: str = "name",
    ) -> tuple[list[dict[str, Any]], int]:
        clauses = ["d.deleted_at IS NULL"]
        params: list[Any] = []
        if not include_hidden:
            clauses.append("d.hidden=0")
        if online is not None:
            clauses.append("d.online=?")
            params.append(int(online))
        if room_id:
            clauses.append("d.room_id=?")
            params.append(room_id)
        if source:
            clauses.append("d.source=?")
            params.append(source)
        order_map = {
            "name": "COALESCE(d.alias, d.name) COLLATE NOCASE ASC",
            "-name": "COALESCE(d.alias, d.name) COLLATE NOCASE DESC",
            "online": "d.online DESC, COALESCE(d.alias, d.name) ASC",
            "recent": "d.last_detected_at DESC",
        }
        order = order_map.get(sort, order_map["name"])
        where = " AND ".join(clauses)
        with self.database.connection() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) FROM devices d WHERE {where}",
                tuple(params),  # noqa: S608
            ).fetchone()[0]
            rows = conn.execute(
                f"SELECT d.*, r.name AS room_name FROM devices d LEFT JOIN rooms r ON r.id=d.room_id "  # noqa: S608
                f"WHERE {where} ORDER BY {order} LIMIT ? OFFSET ?",
                (*params, limit, offset),
            ).fetchall()
            devices = [row_to_dict(row) or {} for row in rows]
            self._attach_tags(conn, devices)
        return devices, total

    def get_device(self, device_id: str) -> dict[str, Any]:
        with self.database.connection() as conn:
            row = conn.execute(
                "SELECT d.*, r.name AS room_name FROM devices d LEFT JOIN rooms r ON r.id=d.room_id "
                "WHERE d.id=? AND d.deleted_at IS NULL",
                (device_id,),
            ).fetchone()
        result = row_to_dict(row)
        if result is None:
            raise NotFoundError("Apparaat", device_id)
        with self.database.connection() as conn:
            self._attach_tags(conn, [result])
        return result

    def list_device_groups(self) -> list[dict[str, Any]]:
        """Return stable physical-device families that should be presented as one device."""
        devices, _ = self.list_devices(limit=4096, include_hidden=False, sort="name")
        buckets: dict[tuple[str, str, str, str, str], list[dict[str, Any]]] = {}
        for device in devices:
            device_type = str(device.get("device_type") or "unknown")
            if device_type not in GROUPED_DEVICE_TYPES:
                continue
            key = (
                str(device.get("connector_id") or ""),
                device_type,
                str(device.get("vendor") or ""),
                str(device.get("model") or ""),
                str(device.get("name") or ""),
            )
            buckets.setdefault(key, []).append(device)
        groups = [
            self._device_group(key, members) for key, members in buckets.items() if len(members) > 1
        ]
        return sorted(groups, key=lambda item: (str(item["name"]).casefold(), str(item["id"])))

    def get_device_group(self, group_id: str) -> dict[str, Any]:
        group = next((item for item in self.list_device_groups() if item["id"] == group_id), None)
        if group is None:
            raise NotFoundError("Apparaatgroep", group_id)
        return group

    @staticmethod
    def _device_group(
        key: tuple[str, str, str, str, str], members: list[dict[str, Any]]
    ) -> dict[str, Any]:
        connector_id, device_type, vendor, model, name = key
        ordered = sorted(
            members,
            key=lambda item: (
                item.get("controller_index") is None,
                item.get("controller_index") or 0,
                str(item["id"]),
            ),
        )
        digest = hashlib.sha256("\x1f".join(key).encode()).hexdigest()[:16]
        first = ordered[0]
        states = [item.get("state") or {} for item in ordered]
        state_fields = (
            "power",
            "brightness",
            "colors",
            "mode",
            "mode_index",
            "speed",
            "direction",
        )
        aggregate_state = {
            field: states[0].get(field)
            if all(state.get(field) == states[0].get(field) for state in states[1:])
            else None
            for field in state_fields
        }
        mixed = any(
            any(state.get(field) != states[0].get(field) for state in states[1:])
            for field in state_fields
            if field in states[0]
        )
        boolean_capabilities = (
            "power",
            "restore",
            "rgb",
            "brightness",
            "color_temperature",
            "effect",
            "speed",
            "direction",
            "multiple_colors",
            "per_zone",
            "per_segment",
            "per_led",
            "profiles",
            "readable_state",
        )
        capabilities: dict[str, Any] = {
            field: all(bool((item.get("capabilities") or {}).get(field)) for item in ordered)
            for field in boolean_capabilities
        }
        capabilities.update(
            {
                "max_leds": sum(int(item.get("led_count") or 0) for item in ordered),
                "min_brightness": max(
                    int((item.get("capabilities") or {}).get("min_brightness") or 0)
                    for item in ordered
                ),
                "max_brightness": min(
                    int((item.get("capabilities") or {}).get("max_brightness") or 100)
                    for item in ordered
                ),
                "min_speed": InventoryService._shared_limit(ordered, "min_speed", max),
                "max_speed": InventoryService._shared_limit(ordered, "max_speed", min),
            }
        )
        modes = []
        for mode in first.get("modes") or []:
            name_key = str(mode.get("name") or "").casefold()
            matches = [
                next(
                    (
                        candidate
                        for candidate in item.get("modes") or []
                        if str(candidate.get("name") or "").casefold() == name_key
                    ),
                    None,
                )
                for item in ordered[1:]
            ]
            signature = {
                field: mode.get(field)
                for field in (
                    "flags",
                    "speed_min",
                    "speed_max",
                    "brightness",
                    "colors_min",
                    "colors_max",
                )
            }
            if all(
                match is not None
                and all(match.get(field) == value for field, value in signature.items())
                for match in matches
            ):
                modes.append(mode)
        return {
            "id": f"{device_type}-{digest}",
            "kind": "device-family",
            "device_type": device_type,
            "connector_id": connector_id,
            "name": name,
            "vendor": vendor or None,
            "model": model or None,
            "online": all(bool(item.get("online")) for item in ordered),
            "online_count": sum(bool(item.get("online")) for item in ordered),
            "module_count": len(ordered),
            "led_count": sum(int(item.get("led_count") or 0) for item in ordered),
            "capabilities": capabilities,
            "state": aggregate_state,
            "modes": modes,
            "mixed": mixed,
            "devices": ordered,
        }

    @staticmethod
    def _shared_limit(
        devices: list[dict[str, Any]], field: str, reducer: Callable[[list[int]], int]
    ) -> int | None:
        values = [
            int(value)
            for item in devices
            if (value := (item.get("capabilities") or {}).get(field)) is not None
        ]
        return reducer(values) if len(values) == len(devices) else None

    def patch_device(self, device_id: str, patch: DevicePatch) -> dict[str, Any]:
        values = patch.model_dump(exclude_unset=True)
        if not values:
            return self.get_device(device_id)
        tags = values.pop("tags", None)
        allowed = {
            "alias",
            "room_id",
            "hidden",
            "favorite",
            "exclude_global",
            "read_only",
            "blocked",
            "owner",
        }
        columns: list[str] = []
        params: list[Any] = []
        for key, value in values.items():
            if key not in allowed:
                continue
            columns.append(f"{key}=?")
            params.append(int(value) if isinstance(value, bool) else value)
        columns.append("updated_at=?")
        params.extend([utc_now(), device_id])
        with self.database.transaction() as conn:
            cursor = conn.execute(
                f"UPDATE devices SET {', '.join(columns)} WHERE id=? AND deleted_at IS NULL",  # noqa: S608
                tuple(params),
            )
            if not cursor.rowcount:
                raise NotFoundError("Apparaat", device_id)
            if tags is not None:
                conn.execute("DELETE FROM device_tags WHERE device_id=?", (device_id,))
                for name in tags:
                    tag_id = str(uuid.uuid4())
                    conn.execute(
                        "INSERT INTO tags(id, name, created_at) VALUES (?, ?, ?) "
                        "ON CONFLICT(name) DO NOTHING",
                        (tag_id, name, utc_now()),
                    )
                    row = conn.execute("SELECT id FROM tags WHERE name=?", (name,)).fetchone()
                    conn.execute(
                        "INSERT INTO device_tags(device_id, tag_id) VALUES (?, ?)",
                        (device_id, row["id"]),
                    )
        return self.get_device(device_id)

    @staticmethod
    def _attach_tags(conn: Any, devices: list[dict[str, Any]]) -> None:
        if not devices:
            return
        identifiers = [device["id"] for device in devices]
        placeholders = ",".join("?" for _ in identifiers)
        rows = conn.execute(
            f"SELECT dt.device_id, t.name FROM device_tags dt JOIN tags t ON t.id=dt.tag_id "  # noqa: S608
            f"WHERE dt.device_id IN ({placeholders}) ORDER BY t.name COLLATE NOCASE",
            identifiers,
        ).fetchall()
        tags: dict[str, list[str]] = {identifier: [] for identifier in identifiers}
        for row in rows:
            tags[row["device_id"]].append(row["name"])
        for device in devices:
            device["tags"] = tags[device["id"]]
