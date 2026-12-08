"""Transactional room and group resource operations."""

from __future__ import annotations

import json
import uuid
from typing import Any

from ..database import Database, utc_now
from ..errors import NotFoundError
from ..repository import Repository, row_to_dict
from ..schemas import GroupCreate, RoomCreate


class ResourceService:
    def __init__(self, database: Database) -> None:
        self.database = database
        self.repo = Repository(database)

    def create_room(self, data: RoomCreate) -> dict[str, Any]:
        identifier = str(uuid.uuid4())
        now = utc_now()
        with self.database.connection() as conn:
            conn.execute(
                "INSERT INTO rooms(id, name, description, sort_order, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (identifier, data.name, data.description, data.sort_order, now, now),
            )
        return self.repo.get("rooms", identifier)

    def list_rooms(self) -> list[dict[str, Any]]:
        with self.database.connection() as conn:
            rows = conn.execute(
                "SELECT r.*, COUNT(d.id) AS device_count FROM rooms r LEFT JOIN devices d "
                "ON d.room_id=r.id AND d.deleted_at IS NULL WHERE r.deleted_at IS NULL "
                "GROUP BY r.id ORDER BY r.sort_order, r.name COLLATE NOCASE"
            ).fetchall()
        return [row_to_dict(row) or {} for row in rows]

    def update_room(self, identifier: str, data: RoomCreate) -> dict[str, Any]:
        with self.database.connection() as conn:
            cursor = conn.execute(
                "UPDATE rooms SET name=?, description=?, sort_order=?, updated_at=? "
                "WHERE id=? AND deleted_at IS NULL",
                (data.name, data.description, data.sort_order, utc_now(), identifier),
            )
            if not cursor.rowcount:
                raise NotFoundError("Kamer", identifier)
        return self.repo.get("rooms", identifier)

    def delete_room(self, identifier: str) -> None:
        with self.database.transaction() as conn:
            cursor = conn.execute(
                "UPDATE rooms SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL",
                (utc_now(), utc_now(), identifier),
            )
            if not cursor.rowcount:
                raise NotFoundError("Kamer", identifier)
            conn.execute(
                "UPDATE devices SET room_id=NULL, updated_at=? WHERE room_id=? AND deleted_at IS NULL",
                (utc_now(), identifier),
            )

    def create_group(self, data: GroupCreate) -> dict[str, Any]:
        identifier = str(uuid.uuid4())
        now = utc_now()
        with self.database.transaction() as conn:
            conn.execute(
                "INSERT INTO device_groups(id, name, description, dynamic_query_json, sort_order, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    identifier,
                    data.name,
                    data.description,
                    json.dumps(data.dynamic_query) if data.dynamic_query else None,
                    data.sort_order,
                    now,
                    now,
                ),
            )
            for index, device_id in enumerate(dict.fromkeys(data.device_ids)):
                conn.execute(
                    "INSERT INTO group_members(group_id, device_id, sort_order) VALUES (?, ?, ?)",
                    (identifier, device_id, index),
                )
        return self.get_group(identifier)

    def list_groups(self) -> list[dict[str, Any]]:
        with self.database.connection() as conn:
            rows = conn.execute(
                "SELECT g.*, COUNT(m.device_id) AS device_count FROM device_groups g "
                "LEFT JOIN group_members m ON m.group_id=g.id WHERE g.deleted_at IS NULL "
                "GROUP BY g.id ORDER BY g.sort_order, g.name COLLATE NOCASE"
            ).fetchall()
        groups = [row_to_dict(row) or {} for row in rows]
        for group in groups:
            group["device_count"] = len(self.get_group(group["id"])["devices"])
        return groups

    def get_group(self, identifier: str) -> dict[str, Any]:
        with self.database.connection() as conn:
            group_row = conn.execute(
                "SELECT * FROM device_groups WHERE id=? AND deleted_at IS NULL", (identifier,)
            ).fetchone()
            members = conn.execute(
                "SELECT d.*, m.sort_order AS membership_order, m.excluded FROM group_members m "
                "JOIN devices d ON d.id=m.device_id WHERE m.group_id=? AND d.deleted_at IS NULL "
                "ORDER BY m.sort_order",
                (identifier,),
            ).fetchall()
        group = row_to_dict(group_row)
        if group is None:
            raise NotFoundError("Groep", identifier)
        devices = [row_to_dict(row) or {} for row in members]
        dynamic = group.get("dynamic_query") or {}
        tag_names = [str(tag).strip() for tag in dynamic.get("tags", []) if str(tag).strip()]
        if tag_names:
            placeholders = ",".join("?" for _ in tag_names)
            required = len(tag_names) if dynamic.get("match", "all") == "all" else 1
            with self.database.connection() as conn:
                dynamic_rows = conn.execute(
                    f"SELECT d.* FROM devices d JOIN device_tags dt ON dt.device_id=d.id "  # noqa: S608
                    "JOIN tags t ON t.id=dt.tag_id WHERE d.deleted_at IS NULL "
                    f"AND t.name IN ({placeholders}) GROUP BY d.id "  # noqa: S608
                    "HAVING COUNT(DISTINCT t.name) >= ? ORDER BY COALESCE(d.alias, d.name)",
                    (*tag_names, required),
                ).fetchall()
            known = {device["id"] for device in devices}
            for row in dynamic_rows:
                device = row_to_dict(row) or {}
                if device["id"] not in known:
                    device["membership_order"] = 100_000 + len(devices)
                    device["excluded"] = False
                    devices.append(device)
        group["devices"] = devices
        return group

    def list_tags(self) -> list[dict[str, Any]]:
        with self.database.connection() as conn:
            rows = conn.execute(
                "SELECT t.*, COUNT(dt.device_id) AS device_count FROM tags t "
                "LEFT JOIN device_tags dt ON dt.tag_id=t.id GROUP BY t.id "
                "ORDER BY t.name COLLATE NOCASE"
            ).fetchall()
        return [row_to_dict(row) or {} for row in rows]

    def update_group(self, identifier: str, data: GroupCreate) -> dict[str, Any]:
        with self.database.transaction() as conn:
            cursor = conn.execute(
                "UPDATE device_groups SET name=?, description=?, dynamic_query_json=?, sort_order=?, updated_at=? "
                "WHERE id=? AND deleted_at IS NULL",
                (
                    data.name,
                    data.description,
                    json.dumps(data.dynamic_query) if data.dynamic_query else None,
                    data.sort_order,
                    utc_now(),
                    identifier,
                ),
            )
            if not cursor.rowcount:
                raise NotFoundError("Groep", identifier)
            conn.execute("DELETE FROM group_members WHERE group_id=?", (identifier,))
            for index, device_id in enumerate(dict.fromkeys(data.device_ids)):
                conn.execute(
                    "INSERT INTO group_members(group_id, device_id, sort_order) VALUES (?, ?, ?)",
                    (identifier, device_id, index),
                )
        return self.get_group(identifier)

    def delete_group(self, identifier: str) -> None:
        with self.database.connection() as conn:
            cursor = conn.execute(
                "UPDATE device_groups SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL",
                (utc_now(), utc_now(), identifier),
            )
            if not cursor.rowcount:
                raise NotFoundError("Groep", identifier)
