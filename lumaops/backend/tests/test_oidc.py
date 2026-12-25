from __future__ import annotations

import base64
import json
import time
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from lumaops_backend.config import Settings
from lumaops_backend.main import create_app
from lumaops_backend.oidc import OidcClient, safe_return_path

ISSUER = "https://auth.example.test/application/o/lumaops/"
CLIENT_ID = "lumaops-test-client"
TOKEN = "correct-horse-battery-staple-test-token"  # noqa: S105 - test-only token


def make_settings(tmp_path: Path, **overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "LUMAOPS_ENV": "test",
        "connector_mode": "mock",
        "auth_enabled": True,
        "LUMAOPS_ADMIN_TOKEN": TOKEN,
        "secure_cookies": False,
        "config_dir": tmp_path / "config",
        "openrgb_config_dir": tmp_path / "openrgb",
        "data_dir": tmp_path / "data",
        "logs_dir": tmp_path / "logs",
        "static_dir": tmp_path / "static",
        "database_url": f"sqlite:///{(tmp_path / 'data' / 'oidc.db').as_posix()}",
        "log_level": "ERROR",
        "oidc_issuer": ISSUER,
        "oidc_client_id": CLIENT_ID,
        "oidc_client_secret": "test-secret",
        "oidc_redirect_uri": "http://testserver/api/v1/auth/oidc/callback",
        "oidc_allowed_groups": "lumaops-admins",
    }
    values.update(overrides)
    return Settings(**values)


def id_token(claims: dict[str, Any]) -> str:
    def part(value: dict[str, Any]) -> str:
        return base64.urlsafe_b64encode(json.dumps(value).encode()).rstrip(b"=").decode()

    return f"{part({'alg': 'RS256'})}.{part(claims)}.signature"


class FakeProvider:
    """Just enough of Authentik: discovery and the token endpoint."""

    def __init__(
        self, groups: list[str], nonce_override: str | None = None, issuer: str = ISSUER
    ) -> None:
        self.groups = groups
        self.nonce_override = nonce_override
        self.issuer = issuer
        self.nonce = ""
        self.token_requests: list[dict[str, list[str]]] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/.well-known/openid-configuration"):
            return httpx.Response(
                200,
                json={
                    "issuer": self.issuer,
                    "authorization_endpoint": "https://auth.example.test/application/o/authorize/",
                    "token_endpoint": "https://auth.example.test/application/o/token/",
                    "userinfo_endpoint": "https://auth.example.test/application/o/userinfo/",
                },
            )
        if request.url.path.endswith("/token/"):
            form = parse_qs(request.content.decode())
            self.token_requests.append(form)
            claims = {
                "iss": self.issuer,
                "aud": CLIENT_ID,
                "sub": "user-123",
                "exp": int(time.time()) + 300,
                "nonce": self.nonce_override if self.nonce_override is not None else self.nonce,
                "preferred_username": "jens",
                "name": "Jens",
                "groups": self.groups,
            }
            return httpx.Response(200, json={"id_token": id_token(claims), "access_token": "at"})
        return httpx.Response(404)


def client_for(tmp_path: Path, provider: FakeProvider) -> TestClient:
    app = create_app(make_settings(tmp_path))
    client = TestClient(app, follow_redirects=False)
    client.__enter__()
    context = app.state.context
    context.oidc = OidcClient(
        context.settings, context.auth, transport=httpx.MockTransport(provider.handler)
    )
    return client


def start_login(
    client: TestClient, provider: FakeProvider, next_path: str = "/scenes"
) -> dict[str, str]:
    start = client.get("/api/v1/auth/oidc/start", params={"next": next_path})
    assert start.status_code == 303
    query = {
        key: values[0]
        for key, values in parse_qs(urlparse(start.headers["location"]).query).items()
    }
    assert query["code_challenge_method"] == "S256"
    assert query["client_id"] == CLIENT_ID
    provider.nonce = query["nonce"]
    return query


def test_sso_login_creates_session_and_audits_actor(tmp_path: Path) -> None:
    provider = FakeProvider(groups=["lumaops-admins"])
    client = client_for(tmp_path, provider)
    status = client.get("/api/v1/auth/status").json()
    assert status["sso"] == {"enabled": True, "provider": "Authentik"}
    assert status["authenticated"] is False

    query = start_login(client, provider)
    callback = client.get(
        "/api/v1/auth/oidc/callback", params={"code": "abc", "state": query["state"]}
    )
    assert callback.status_code == 303
    assert callback.headers["location"] == "/scenes"
    assert provider.token_requests[0]["code_verifier"][0]

    status = client.get("/api/v1/auth/status").json()
    assert status["authenticated"] is True
    assert status["user"] == "oidc:jens"
    audit = client.get("/api/v1/audit").json()
    items = audit["items"] if isinstance(audit, dict) else audit
    assert any(
        item["action"] == "auth.sso_login" and item["actor"] == "oidc:jens" for item in items
    )
    client.__exit__(None, None, None)


def test_sso_login_refuses_user_outside_allowed_group(tmp_path: Path) -> None:
    provider = FakeProvider(groups=["family"])
    client = client_for(tmp_path, provider)
    query = start_login(client, provider)
    callback = client.get(
        "/api/v1/auth/oidc/callback", params={"code": "abc", "state": query["state"]}
    )
    assert callback.headers["location"] == "/?aanmelden=geweigerd"
    assert client.get("/api/v1/auth/status").json()["authenticated"] is False
    client.__exit__(None, None, None)


@pytest.mark.parametrize(
    ("provider", "tamper_state", "expected"),
    [
        (FakeProvider(groups=["lumaops-admins"]), True, "verlopen"),
        (FakeProvider(groups=["lumaops-admins"], nonce_override="other"), False, "mislukt"),
    ],
)
def test_sso_login_rejects_state_or_nonce_mismatch(
    tmp_path: Path, provider: FakeProvider, tamper_state: bool, expected: str
) -> None:
    client = client_for(tmp_path, provider)
    query = start_login(client, provider)
    state = "forged" if tamper_state else query["state"]
    callback = client.get("/api/v1/auth/oidc/callback", params={"code": "abc", "state": state})
    assert callback.headers["location"] == f"/?aanmelden={expected}"
    assert client.get("/api/v1/auth/status").json()["authenticated"] is False
    client.__exit__(None, None, None)


def test_provider_error_and_missing_flow_cookie(tmp_path: Path) -> None:
    provider = FakeProvider(groups=["lumaops-admins"])
    client = client_for(tmp_path, provider)
    cancelled = client.get(
        "/api/v1/auth/oidc/callback", params={"error": "access_denied", "state": "x"}
    )
    assert cancelled.headers["location"] == "/?aanmelden=geannuleerd"
    no_cookie = client.get("/api/v1/auth/oidc/callback", params={"code": "abc", "state": "x"})
    assert no_cookie.headers["location"] == "/?aanmelden=verlopen"
    client.__exit__(None, None, None)


def test_token_login_still_works_as_emergency_access(tmp_path: Path) -> None:
    client = client_for(tmp_path, FakeProvider(groups=[]))
    assert client.post("/api/v1/auth/login", json={"token": TOKEN}).status_code == 200
    assert client.get("/api/v1/auth/status").json()["user"] == "local-admin"
    client.__exit__(None, None, None)


def test_oidc_configuration_is_all_or_nothing(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="half geconfigureerd"):
        make_settings(tmp_path, oidc_client_secret=None)
    with pytest.raises(ValueError, match="OIDC_ALLOWED_GROUPS"):
        make_settings(tmp_path, oidc_allowed_groups="")
    disabled = make_settings(
        tmp_path, oidc_issuer="", oidc_client_id="", oidc_client_secret=None, oidc_redirect_uri=""
    )
    assert disabled.oidc_configured is False


@pytest.mark.parametrize(
    "value", ["https://evil.example/", "//evil.example", "/api/v1/devices", "", None, "\\\\evil"]
)
def test_return_path_never_leaves_the_app(value: str | None) -> None:
    assert safe_return_path(value) == "/"
