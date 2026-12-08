"""Connector lifecycle and lookup registry."""

from __future__ import annotations

import asyncio
from collections.abc import Iterable

from ..errors import NotFoundError
from .base import Connector, ConnectorHealth


class ConnectorRegistry:
    def __init__(self, connectors: Iterable[Connector]) -> None:
        self._connectors = {connector.id: connector for connector in connectors}

    async def start(self) -> None:
        await asyncio.gather(*(connector.start() for connector in self._connectors.values()))

    async def stop(self) -> None:
        await asyncio.gather(
            *(connector.stop() for connector in self._connectors.values()),
            return_exceptions=True,
        )

    def get(self, connector_id: str) -> Connector:
        try:
            return self._connectors[connector_id]
        except KeyError as exc:
            raise NotFoundError("Connector", connector_id) from exc

    def all(self) -> tuple[Connector, ...]:
        return tuple(self._connectors.values())

    async def health(self) -> dict[str, ConnectorHealth]:
        results = await asyncio.gather(
            *(connector.health() for connector in self._connectors.values()),
            return_exceptions=True,
        )
        health: dict[str, ConnectorHealth] = {}
        for connector, result in zip(self._connectors.values(), results, strict=True):
            if isinstance(result, BaseException):
                from .base import HealthStatus

                health[connector.id] = ConnectorHealth(
                    status=HealthStatus.UNHEALTHY,
                    message=str(result),
                    connected=False,
                )
            else:
                health[connector.id] = result
        return health
