"""Normalized application errors."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(slots=True)
class LumaOpsError(Exception):
    code: str
    message: str
    status_code: int = 400
    details: dict[str, Any] = field(default_factory=dict)
    recovery: list[str] = field(default_factory=list)

    def __str__(self) -> str:
        return self.message


class NotFoundError(LumaOpsError):
    def __init__(self, resource: str, identifier: str) -> None:
        super().__init__(
            code="not_found",
            message=f"{resource} is niet gevonden.",
            status_code=404,
            details={"resource": resource, "id": identifier},
        )


class ConflictError(LumaOpsError):
    def __init__(self, message: str, **details: Any) -> None:
        super().__init__("conflict", message, 409, details)


class ConnectorError(LumaOpsError):
    def __init__(
        self,
        code: str,
        message: str,
        *,
        status_code: int = 503,
        retryable: bool = False,
        details: dict[str, Any] | None = None,
    ) -> None:
        merged = dict(details or {})
        merged["retryable"] = retryable
        super().__init__(code, message, status_code, merged)
