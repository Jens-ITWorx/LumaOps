"""Small transactional repository helpers for the SQLite data model."""

from __future__ import annotations

import json
import sqlite3
import uuid
from typing import Any

from .database import Database, utc_now
from .errors import NotFoundError

JSON_FIELDS = {
    "config_json",
    "capabilities_json",
    "state_json",
    "zones_json",
    "modes_json",
    "metadata_json",
    "dynamic_query_json",
    "trigger_json",
    "actions_json",
    "desired_state_json",
    "prior_state_json",
    "applied_state_json",
    "detail_json",
    "report_json",
    "result_json",
}


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    result = dict(row)
    for key in JSON_FIELDS & result.keys():
        if result[key] is not None:
            result[key.removesuffix("_json")] = json.loads(result.pop(key))
    for key in (
        "enabled",
        "online",
        "hidden",
        "favorite",
        "exclude_global",
        "read_only",
        "blocked",
        "experimental",
        "required",
        "excluded",
        "completed",
    ):
        if key in result:
            result[key] = bool(result[key])
    return result


class Repository:
    def __init__(self, database: Database) -> None:
        self.database = database

    def list_rows(
        self,
        table: str,
        *,
        where: str = "1=1",
        params: tuple[Any, ...] = (),
        order_by: str = "created_at DESC",
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[dict[str, Any]], int]:
        checked_table = safe_identifier(table)
        with self.database.connection() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) FROM {checked_table} WHERE {where}",
                params,  # noqa: S608
            ).fetchone()[0]
            rows = conn.execute(
                f"SELECT * FROM {checked_table} WHERE {where} ORDER BY {order_by} LIMIT ? OFFSET ?",  # noqa: S608
                (*params, limit, offset),
            ).fetchall()
        return [row_to_dict(row) or {} for row in rows], total

    def get(self, table: str, identifier: str) -> dict[str, Any]:
        checked_table = safe_identifier(table)
        with self.database.connection() as conn:
            row = conn.execute(
                f"SELECT * FROM {checked_table} WHERE id = ? AND deleted_at IS NULL",  # noqa: S608
                (identifier,),
            ).fetchone()
        result = row_to_dict(row)
        if result is None:
            raise NotFoundError(table, identifier)
        return result

    def audit(
        self,
        *,
        request_id: str,
        actor: str,
        action: str,
        resource_type: str,
        resource_id: str | None,
        outcome: str,
        detail: dict[str, Any] | None = None,
    ) -> str:
        event_id = str(uuid.uuid4())
        with self.database.connection() as conn:
            conn.execute(
                "INSERT INTO audit_events(id, request_id, actor, action, resource_type, "
                "resource_id, outcome, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    event_id,
                    request_id,
                    actor,
                    action,
                    resource_type,
                    resource_id,
                    outcome,
                    json.dumps(detail or {}, separators=(",", ":")),
                    utc_now(),
                ),
            )
        return event_id

    def activity(
        self,
        title: str,
        message: str,
        *,
        category: str = "system",
        severity: str = "info",
        resource_type: str | None = None,
        resource_id: str | None = None,
        detail: dict[str, Any] | None = None,
    ) -> str:
        event_id = str(uuid.uuid4())
        with self.database.connection() as conn:
            conn.execute(
                "INSERT INTO activity(id, category, severity, title, message, resource_type, "
                "resource_id, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    event_id,
                    category,
                    severity,
                    title,
                    message,
                    resource_type,
                    resource_id,
                    json.dumps(detail or {}, separators=(",", ":")),
                    utc_now(),
                ),
            )
        return event_id


def safe_identifier(value: str) -> str:
    if not value.replace("_", "").isalnum():
        raise ValueError("Ongeldige SQL-identifier")
    return value
