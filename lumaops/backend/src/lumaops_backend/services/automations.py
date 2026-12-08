"""Extensible MVP automation engine with cooldown and conflict locks."""

from __future__ import annotations

import asyncio
import contextlib
import json
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from ..connectors.base import DeviceState
from ..database import Database, utc_now
from ..errors import NotFoundError
from ..repository import Repository
from ..schemas import AutomationCreate
from .commands import CommandService
from .scenes import SceneService


class AutomationService:
    def __init__(self, database: Database, commands: CommandService, scenes: SceneService) -> None:
        self.database = database
        self.commands = commands
        self.scenes = scenes
        self.repo = Repository(database)
        self._task: asyncio.Task[None] | None = None
        self._locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        self._stopping = False

    async def start(self) -> None:
        self._stopping = False
        self._task = asyncio.create_task(self._loop(), name="automation-scheduler")

    async def stop(self) -> None:
        self._stopping = True
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task

    async def _loop(self) -> None:
        while not self._stopping:
            now = utc_now()
            with self.database.connection() as conn:
                rows = conn.execute(
                    "SELECT id FROM automations WHERE enabled=1 AND deleted_at IS NULL "
                    "AND next_run_at IS NOT NULL AND next_run_at <= ?",
                    (now,),
                ).fetchall()
            for row in rows:
                asyncio.create_task(self.run(row["id"], {"type": "schedule"}))
            await asyncio.sleep(15)

    def create(self, data: AutomationCreate) -> dict[str, Any]:
        identifier = str(uuid.uuid4())
        now = utc_now()
        next_run = self._next_run(data.trigger, data.timezone)
        with self.database.connection() as conn:
            conn.execute(
                "INSERT INTO automations(id, name, description, enabled, trigger_json, actions_json, timezone, "
                "cooldown_seconds, conflict_key, next_run_at, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    identifier,
                    data.name,
                    data.description,
                    int(data.enabled),
                    json.dumps(data.trigger, separators=(",", ":")),
                    json.dumps(data.actions, separators=(",", ":")),
                    data.timezone,
                    data.cooldown_seconds,
                    data.conflict_key,
                    next_run,
                    now,
                    now,
                ),
            )
        return self.get(identifier)

    def list(self, limit: int = 100, offset: int = 0) -> tuple[list[dict[str, Any]], int]:
        return self.repo.list_rows(
            "automations",
            where="deleted_at IS NULL",
            order_by="name COLLATE NOCASE",
            limit=limit,
            offset=offset,
        )

    def get(self, identifier: str) -> dict[str, Any]:
        return self.repo.get("automations", identifier)

    def update(self, identifier: str, data: AutomationCreate) -> dict[str, Any]:
        next_run = self._next_run(data.trigger, data.timezone)
        with self.database.connection() as conn:
            cursor = conn.execute(
                "UPDATE automations SET name=?, description=?, enabled=?, trigger_json=?, actions_json=?, timezone=?, "
                "cooldown_seconds=?, conflict_key=?, next_run_at=?, updated_at=? "
                "WHERE id=? AND deleted_at IS NULL",
                (
                    data.name,
                    data.description,
                    int(data.enabled),
                    json.dumps(data.trigger, separators=(",", ":")),
                    json.dumps(data.actions, separators=(",", ":")),
                    data.timezone,
                    data.cooldown_seconds,
                    data.conflict_key,
                    next_run,
                    utc_now(),
                    identifier,
                ),
            )
            if not cursor.rowcount:
                raise NotFoundError("Automation", identifier)
        return self.get(identifier)

    def delete(self, identifier: str) -> None:
        with self.database.connection() as conn:
            cursor = conn.execute(
                "UPDATE automations SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL",
                (utc_now(), utc_now(), identifier),
            )
            if not cursor.rowcount:
                raise NotFoundError("Automation", identifier)

    async def run(self, identifier: str, trigger: dict[str, Any] | None = None) -> dict[str, Any]:
        automation = self.get(identifier)
        key = automation["conflict_key"] or identifier
        if self._locks[key].locked():
            return self._record_skipped(automation, "conflict")
        if automation["last_run_at"] and automation["cooldown_seconds"]:
            last = datetime.fromisoformat(automation["last_run_at"])
            if datetime.now(UTC) < last + timedelta(seconds=automation["cooldown_seconds"]):
                return self._record_skipped(automation, "cooldown")
        run_id = str(uuid.uuid4())
        started = utc_now()
        with self.database.connection() as conn:
            conn.execute(
                "INSERT INTO automation_runs(id, automation_id, status, trigger_json, started_at) "
                "VALUES (?, ?, 'running', ?, ?)",
                (run_id, identifier, json.dumps(trigger or {"type": "manual"}), started),
            )
        results: list[dict[str, Any]] = []
        status = "succeeded"
        error: str | None = None
        async with self._locks[key]:
            try:
                for action in automation["actions"]:
                    results.append(await self._execute_action(action))
            except Exception as exc:
                status = "failed"
                error = str(exc)
        finished = utc_now()
        next_run = self._next_run(automation["trigger"], automation["timezone"])
        with self.database.transaction() as conn:
            conn.execute(
                "UPDATE automation_runs SET status=?, result_json=?, error=?, finished_at=? WHERE id=?",
                (status, json.dumps(results, default=str), error, finished, run_id),
            )
            conn.execute(
                "UPDATE automations SET last_run_at=?, next_run_at=?, last_error=?, updated_at=? WHERE id=?",
                (finished, next_run, error, finished, identifier),
            )
        return {"id": run_id, "status": status, "results": results, "error": error}

    async def _execute_action(self, action: dict[str, Any]) -> dict[str, Any]:
        kind = action.get("type")
        if kind == "scene":
            return await self.scenes.apply(str(action["scene_id"]))
        if kind == "device":
            return await self.commands.execute_device(
                str(action["device_id"]), DeviceState.model_validate(action["state"])
            )
        if kind == "all_off":
            return await self.commands.all_off()
        if kind == "notification":
            event_id = self.repo.activity(
                str(action.get("title", "Automation")),
                str(action.get("message", "Automation uitgevoerd.")),
                category="automation",
            )
            return {"status": "created", "activity_id": event_id}
        raise ValueError(f"Onbekende automationactie: {kind}")

    def _record_skipped(self, automation: dict[str, Any], reason: str) -> dict[str, Any]:
        run_id = str(uuid.uuid4())
        now = utc_now()
        with self.database.connection() as conn:
            conn.execute(
                "INSERT INTO automation_runs(id, automation_id, status, trigger_json, result_json, "
                "started_at, finished_at) VALUES (?, ?, 'skipped', ?, ?, ?, ?)",
                (
                    run_id,
                    automation["id"],
                    json.dumps({"type": "manual"}),
                    json.dumps({"reason": reason}),
                    now,
                    now,
                ),
            )
        return {"id": run_id, "status": "skipped", "reason": reason}

    @staticmethod
    def _next_run(trigger: dict[str, Any], timezone: str) -> str | None:
        if trigger.get("type") not in {"time", "weekday"}:
            return None
        hour, minute = map(int, str(trigger.get("at", "00:00")).split(":"))
        zone = ZoneInfo(timezone)
        now = datetime.now(zone)
        candidate = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        weekdays = set(trigger.get("weekdays", range(7)))
        for _ in range(8):
            if candidate > now and candidate.weekday() in weekdays:
                return candidate.astimezone(UTC).isoformat()
            candidate += timedelta(days=1)
        return None
