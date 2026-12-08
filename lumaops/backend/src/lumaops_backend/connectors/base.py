"""Brand-neutral connector contract used by every application service."""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Awaitable, Callable
from datetime import datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field, field_validator

from ..errors import ConnectorError


class HealthStatus(StrEnum):
    HEALTHY = "healthy"
    DEGRADED = "degraded"
    UNHEALTHY = "unhealthy"
    UNKNOWN = "unknown"


class ConnectorHealth(BaseModel):
    status: HealthStatus
    message: str
    connected: bool = False
    latency_ms: float | None = None
    last_success_at: datetime | None = None
    details: dict[str, Any] = Field(default_factory=dict)


class DeviceCapabilities(BaseModel):
    power: bool = False
    restore: bool = False
    rgb: bool = False
    brightness: bool = False
    color_temperature: bool = False
    effect: bool = False
    speed: bool = False
    direction: bool = False
    multiple_colors: bool = False
    per_zone: bool = False
    per_segment: bool = False
    per_led: bool = False
    profiles: bool = False
    readable_state: bool = True
    max_leds: int = 0
    min_brightness: int = 0
    max_brightness: int = 100
    min_speed: int | None = None
    max_speed: int | None = None


class RGBColor(BaseModel):
    red: int = Field(ge=0, le=255)
    green: int = Field(ge=0, le=255)
    blue: int = Field(ge=0, le=255)

    @classmethod
    def from_hex(cls, value: str) -> RGBColor:
        value = value.removeprefix("#")
        if len(value) != 6:
            raise ValueError("Een RGB-kleur vereist exact zes hexadecimale tekens")
        try:
            return cls(red=int(value[0:2], 16), green=int(value[2:4], 16), blue=int(value[4:6], 16))
        except ValueError as exc:
            raise ValueError("Ongeldige hexadecimale RGB-kleur") from exc

    def to_hex(self) -> str:
        return f"#{self.red:02X}{self.green:02X}{self.blue:02X}"


class DeviceState(BaseModel):
    power: bool | None = None
    brightness: int | None = Field(default=None, ge=0, le=100)
    colors: list[RGBColor] | None = None
    mode: str | None = None
    mode_index: int | None = Field(default=None, ge=0)
    speed: int | None = Field(default=None, ge=0)
    direction: int | None = Field(default=None, ge=0, le=5)
    zone_index: int | None = Field(default=None, ge=0)
    led_index: int | None = Field(default=None, ge=0)
    transition_ms: int | None = Field(default=None, ge=0, le=60_000)

    @field_validator("colors")
    @classmethod
    def limit_colors(cls, value: list[RGBColor] | None) -> list[RGBColor] | None:
        if value is not None and len(value) > 65_535:
            raise ValueError("Te veel kleuren in één opdracht")
        return value


class ConnectorDevice(BaseModel):
    external_id: str
    fingerprint: str
    name: str
    vendor: str | None = None
    model: str | None = None
    serial: str | None = None
    location: str | None = None
    ip_address: str | None = None
    firmware_version: str | None = None
    controller_index: int | None = None
    source: str
    device_type: str = "unknown"
    capabilities: DeviceCapabilities
    state: DeviceState = Field(default_factory=DeviceState)
    zones: list[dict[str, Any]] = Field(default_factory=list)
    modes: list[dict[str, Any]] = Field(default_factory=list)
    led_count: int = 0
    online: bool = True
    experimental: bool = False
    metadata: dict[str, Any] = Field(default_factory=dict)


InventoryCallback = Callable[[str], Awaitable[Any]]


class Connector(ABC):
    id: str
    kind: str

    @abstractmethod
    async def start(self) -> None: ...

    @abstractmethod
    async def stop(self) -> None: ...

    @abstractmethod
    async def test_connection(self) -> ConnectorHealth: ...

    @abstractmethod
    async def health(self) -> ConnectorHealth: ...

    @abstractmethod
    async def discover(self) -> list[ConnectorDevice]: ...

    @abstractmethod
    async def inventory(self) -> list[ConnectorDevice]: ...

    async def rescan(self) -> None:
        """Request fresh discovery when a connector has no specialized rescan command."""
        await self.inventory()

    @abstractmethod
    async def get_state(self, external_id: str) -> DeviceState: ...

    @abstractmethod
    async def set_state(self, external_id: str, state: DeviceState) -> DeviceState: ...

    async def resize_zone(self, external_id: str, zone_index: int, new_size: int) -> None:
        """Resize an addressable zone when the connector supports it."""
        del external_id, zone_index, new_size
        raise ConnectorError(
            "zone_resize_unsupported",
            "Deze connector ondersteunt geen wijzigbare zones.",
            status_code=409,
            retryable=False,
        )

    @abstractmethod
    def configuration_schema(self) -> dict[str, Any]: ...

    @abstractmethod
    def set_inventory_callback(self, callback: InventoryCallback | None) -> None: ...
