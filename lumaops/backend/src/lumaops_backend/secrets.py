"""Authenticated encryption for connector secrets."""

from __future__ import annotations

import os

from cryptography.fernet import Fernet, InvalidToken

from .config import Settings
from .errors import LumaOpsError


class SecretStore:
    def __init__(self, settings: Settings) -> None:
        self.path = settings.config_dir / "secret.key"
        key = (
            settings.secret_key.encode("ascii")
            if settings.secret_key
            else self._load_or_create_key()
        )
        try:
            self._fernet = Fernet(key)
        except (ValueError, TypeError) as exc:
            raise LumaOpsError(
                "invalid_secret_key",
                "De persistente LumaOps-encryptiesleutel is ongeldig.",
                500,
                recovery=["Herstel secret.key uit de appdata-back-up"],
            ) from exc

    def _load_or_create_key(self) -> bytes:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if self.path.exists():
            return self.path.read_bytes().strip()
        key = Fernet.generate_key()
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
        descriptor = os.open(self.path, flags, 0o600)
        try:
            os.write(descriptor, key + b"\n")
        finally:
            os.close(descriptor)
        with contextlib_suppress_on_windows():
            self.path.chmod(0o600)
        return key

    def encrypt(self, value: str) -> bytes:
        return self._fernet.encrypt(value.encode("utf-8"))

    def decrypt(self, value: bytes) -> str:
        try:
            return self._fernet.decrypt(value).decode("utf-8")
        except InvalidToken as exc:
            raise LumaOpsError(
                "secret_decryption_failed",
                "Een connectorsecret kan niet worden ontsleuteld.",
                500,
                recovery=[
                    "Herstel de bijbehorende secret.key",
                    "Voer het connectorsecret opnieuw in",
                ],
            ) from exc


class contextlib_suppress_on_windows:
    """Ignore chmod limitations without hiding key I/O failures."""

    def __enter__(self) -> None:
        return None

    def __exit__(self, exc_type: object, exc: object, traceback: object) -> bool:
        return isinstance(exc, PermissionError)
