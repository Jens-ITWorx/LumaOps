"""Deterministic connector for tests and explicit non-production demos."""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime
from typing import Any

from ..errors import ConnectorError
from .base import (
    Connector,
    ConnectorDevice,
    ConnectorHealth,
    DeviceCapabilities,
    DeviceState,
    HealthStatus,
    InventoryCallback,
    RGBColor,
)


class MockOpenRGBAdapter(Connector):
    id = "openrgb-mock"
    kind = "mock-openrgb"

    def __init__(self) -> None:
        self._started = False
        self._callback: InventoryCallback | None = None
        self._devices = {
            "mock-mainboard": ConnectorDevice(
                external_id="mock-mainboard",
                fingerprint="mock-mainboard",
                name="Aurora Mainboard",
                vendor="LumaOps Lab",
                model="Virtual RGB Controller",
                serial="MOCK-001",
                location="mock://mainboard",
                firmware_version="1.0",
                controller_index=0,
                source="mock",
                device_type="motherboard",
                capabilities=DeviceCapabilities(
                    power=True,
                    restore=True,
                    rgb=True,
                    brightness=True,
                    effect=True,
                    speed=True,
                    multiple_colors=True,
                    per_zone=True,
                    per_led=True,
                    profiles=True,
                    max_leds=12,
                    min_speed=1,
                    max_speed=10,
                ),
                state=DeviceState(
                    power=True,
                    brightness=72,
                    colors=[RGBColor(red=86, green=92, blue=255)] * 12,
                    mode="Static",
                    mode_index=0,
                    speed=5,
                ),
                zones=[
                    {
                        "index": 0,
                        "name": "Mainboard",
                        "type": 1,
                        "led_count": 8,
                        "leds_min": 8,
                        "leds_max": 8,
                    },
                    {
                        "index": 1,
                        "name": "ARGB header",
                        "type": 1,
                        "led_count": 4,
                        "leds_min": 0,
                        "leds_max": 120,
                    },
                ],
                modes=[
                    {"index": 0, "name": "Static", "brightness": True},
                    {"index": 1, "name": "Breathing", "speed_min": 1, "speed_max": 10},
                    {"index": 2, "name": "Rainbow", "speed_min": 1, "speed_max": 10},
                ],
                led_count=12,
            ),
            "mock-desk-light": ConnectorDevice(
                external_id="mock-desk-light",
                fingerprint="mock-desk-light",
                name="Bureaulamp",
                vendor="WLED",
                model="ESP32 strip",
                serial="AA:BB:CC:DD:EE:01",
                location="mock://desk",
                ip_address="192.0.2.42",
                firmware_version="0.15.0",
                controller_index=1,
                source="mock",
                device_type="light",
                capabilities=DeviceCapabilities(
                    power=True,
                    restore=True,
                    rgb=True,
                    brightness=True,
                    effect=True,
                    multiple_colors=True,
                    per_zone=True,
                    max_leds=30,
                ),
                state=DeviceState(
                    power=False,
                    brightness=40,
                    colors=[RGBColor(red=255, green=154, blue=92)],
                    mode="Solid",
                ),
                zones=[
                    {
                        "index": 0,
                        "name": "Desk",
                        "type": 1,
                        "led_count": 30,
                        "leds_min": 30,
                        "leds_max": 30,
                    }
                ],
                modes=[{"index": 0, "name": "Solid"}, {"index": 1, "name": "Colorloop"}],
                led_count=30,
            ),
        }

    async def start(self) -> None:
        self._started = True

    async def stop(self) -> None:
        self._started = False

    def set_inventory_callback(self, callback: InventoryCallback | None) -> None:
        self._callback = callback

    async def test_connection(self) -> ConnectorHealth:
        return await self.health()

    async def health(self) -> ConnectorHealth:
        return ConnectorHealth(
            status=HealthStatus.HEALTHY if self._started else HealthStatus.DEGRADED,
            message="Mockadapter actief — geen echte hardware."
            if self._started
            else "Mockadapter gestopt.",
            connected=self._started,
            last_success_at=datetime.now(UTC) if self._started else None,
            details={"mock": True, "device_count": len(self._devices)},
        )

    async def discover(self) -> list[ConnectorDevice]:
        return await self.inventory()

    async def inventory(self) -> list[ConnectorDevice]:
        return [deepcopy(device) for device in self._devices.values()]

    async def get_state(self, external_id: str) -> DeviceState:
        return deepcopy(self._devices[external_id].state)

    async def set_state(self, external_id: str, state: DeviceState) -> DeviceState:
        current = self._devices[external_id].state
        patch = state.model_dump(exclude_none=True)
        merged = current.model_dump()
        merged.update(patch)
        updated = DeviceState.model_validate(merged)
        if updated.power is False:
            updated.colors = [RGBColor(red=0, green=0, blue=0)] * max(
                1, self._devices[external_id].led_count
            )
        elif updated.power is True and not updated.colors:
            updated.colors = [RGBColor(red=255, green=255, blue=255)]
        self._devices[external_id].state = updated
        return deepcopy(updated)

    async def resize_zone(self, external_id: str, zone_index: int, new_size: int) -> None:
        device = self._devices[external_id]
        if not 0 <= zone_index < len(device.zones):
            raise ConnectorError(
                "zone_index_invalid",
                "OpenRGB-zoneindex valt buiten bereik.",
                status_code=400,
            )
        zone = device.zones[zone_index]
        lower = int(zone.get("leds_min", zone["led_count"]))
        upper = int(zone.get("leds_max", zone["led_count"]))
        if not min(lower, upper) <= new_size <= max(lower, upper):
            raise ConnectorError(
                "zone_size_invalid",
                "Nieuwe OpenRGB-zonegrootte valt buiten bereik.",
                status_code=400,
                details={"minimum": lower, "maximum": upper},
            )
        zone["led_count"] = new_size
        device.led_count = sum(int(item["led_count"]) for item in device.zones)
        color = (
            device.state.colors[0]
            if device.state.colors
            else RGBColor(red=255, green=255, blue=255)
        )
        device.state.colors = [color] * device.led_count

    def configuration_schema(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {},
            "secret_fields": [],
            "warning": "TESTMODUS: opdrachten bereiken geen echte hardware.",
        }
