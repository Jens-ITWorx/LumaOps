"""Versioned API request/response schemas."""

from __future__ import annotations

import re
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator

from .connectors.base import DeviceState


class Page(BaseModel):
    items: list[dict[str, Any]]
    total: int
    limit: int
    offset: int


class DevicePatch(BaseModel):
    alias: str | None = Field(default=None, max_length=120)
    room_id: str | None = None
    hidden: bool | None = None
    favorite: bool | None = None
    exclude_global: bool | None = None
    read_only: bool | None = None
    blocked: bool | None = None
    owner: Literal["openrgb", "native", "home_assistant", "unmanaged"] | None = None
    tags: list[str] | None = Field(default=None, max_length=100)

    @field_validator("tags")
    @classmethod
    def normalize_tags(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        normalized = [tag.strip() for tag in value if tag.strip()]
        if any(len(tag) > 64 for tag in normalized):
            raise ValueError("Tags mogen maximaal 64 tekens bevatten")
        return list(dict.fromkeys(normalized))


class DeviceCommandRequest(BaseModel):
    state: DeviceState


class ZoneResizeRequest(BaseModel):
    led_count: int = Field(ge=0, le=65_535)


class NamedResourceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        if not (value := value.strip()):
            raise ValueError("Naam mag niet leeg zijn")
        return value


class RoomCreate(NamedResourceCreate):
    sort_order: int = 0


class GroupCreate(NamedResourceCreate):
    device_ids: list[str] = Field(default_factory=list, max_length=4096)
    dynamic_query: dict[str, Any] | None = None
    sort_order: int = 0


class SceneItemInput(BaseModel):
    target_type: Literal["device", "group"]
    target_id: str
    state: DeviceState
    required: bool = True
    sort_order: int = 0


class SceneCreate(NamedResourceCreate):
    favorite: bool = False
    items: list[SceneItemInput] = Field(default_factory=list, max_length=4096)


class SceneImportRequest(BaseModel):
    format: Literal["lumaops-scene-v1"]
    scene: SceneCreate


class SceneApplyRequest(BaseModel):
    rollback_on_failure: bool = True


class AutomationCreate(NamedResourceCreate):
    enabled: bool = True
    trigger: dict[str, Any]
    actions: list[dict[str, Any]] = Field(min_length=1, max_length=100)
    timezone: str = "Europe/Brussels"
    cooldown_seconds: int = Field(default=0, ge=0, le=604800)
    conflict_key: str | None = Field(default=None, max_length=120)

    @field_validator("trigger")
    @classmethod
    def validate_trigger(cls, value: dict[str, Any]) -> dict[str, Any]:
        if value.get("type") not in {"time", "weekday"}:
            raise ValueError("Alleen tijdgestuurde automations worden ondersteund")
        at = value.get("at")
        if not isinstance(at, str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", at):
            raise ValueError("Een automationtijd moet HH:MM tussen 00:00 en 23:59 zijn")
        weekdays = value.get("weekdays")
        if not isinstance(weekdays, list) or not weekdays:
            raise ValueError("Selecteer minstens één weekdag")
        if any(
            isinstance(day, bool) or not isinstance(day, int) or day < 0 or day > 6
            for day in weekdays
        ):
            raise ValueError("Weekdagen moeten unieke waarden van 0 tot en met 6 zijn")
        if len(set(weekdays)) != len(weekdays):
            raise ValueError("Weekdagen mogen niet dubbel voorkomen")
        return value

    @field_validator("actions")
    @classmethod
    def validate_actions(cls, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        for action in value:
            kind = action.get("type")
            if kind == "scene":
                if not isinstance(action.get("scene_id"), str) or not action["scene_id"].strip():
                    raise ValueError("Een scèneactie vereist een geldige scene_id")
            elif kind == "device":
                if not isinstance(action.get("device_id"), str) or not action["device_id"].strip():
                    raise ValueError("Een apparaat-actie vereist een geldige device_id")
                if not isinstance(action.get("state"), dict):
                    raise ValueError("Een apparaat-actie vereist een geldige state")
                DeviceState.model_validate(action["state"])
            elif kind == "notification":
                if "title" in action and not isinstance(action["title"], str):
                    raise ValueError("De titel van een notificatie moet tekst zijn")
                if "message" in action and not isinstance(action["message"], str):
                    raise ValueError("Het bericht van een notificatie moet tekst zijn")
            elif kind != "all_off":
                raise ValueError(f"Onbekende automationactie: {kind}")
        return value

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        value = value.strip()
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as exc:
            raise ValueError("Gebruik een geldige IANA-tijdzone") from exc
        return value


class SetupCompleteRequest(BaseModel):
    appdata_confirmed: bool
    backup_location_confirmed: bool | None = None
    backup_confirmed: bool | None = None

    @model_validator(mode="after")
    def _normalize_backup(self) -> SetupCompleteRequest:
        if self.backup_location_confirmed is None and self.backup_confirmed is not None:
            self.backup_location_confirmed = self.backup_confirmed
        if self.backup_location_confirmed is None:
            raise ValueError("Veld 'backup_location_confirmed' of 'backup_confirmed' is verplicht.")
        return self


class SettingUpdate(BaseModel):
    value: Any


class ConnectorSecretInput(BaseModel):
    key: str = Field(pattern=r"^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$")
    value: str = Field(min_length=1, max_length=16384)
