"""OpenID Connect single sign-on (authorization code flow with PKCE) for Authentik.

The ID token is obtained over a direct TLS back channel with the client secret, so its
issuer is established by TLS (OIDC Core 3.1.3.7); the claims are still checked here:
issuer, audience, expiry, nonce and group membership.
"""

from __future__ import annotations

import base64
import hashlib
import json
import secrets
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

import httpx

from .auth import AuthManager
from .config import Settings

FLOW_COOKIE = "lumaops_oidc"
FLOW_COOKIE_PATH = "/api/v1/auth/oidc"
FLOW_MAX_AGE = 10 * 60
DISCOVERY_TTL = 60 * 60
CLOCK_SKEW = 60
SCOPES = "openid profile email"


class OidcFailure(Exception):
    """A login that must end on the splash screen with a short reason code."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(detail or code)
        self.code = code
        self.detail = detail


@dataclass(frozen=True)
class OidcIdentity:
    subject: str
    username: str
    name: str
    groups: tuple[str, ...]


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _same_issuer(left: str, right: str) -> bool:
    return left.rstrip("/") == right.rstrip("/")


def safe_return_path(value: str | None) -> str:
    """Only same-origin absolute paths; anything else returns to the overview."""
    if not value or not value.startswith("/") or value.startswith("//") or "\\" in value:
        return "/"
    if value.startswith("/api/"):
        return "/"
    return value[:512]


class OidcClient:
    def __init__(
        self,
        settings: Settings,
        auth: AuthManager,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.settings = settings
        self.auth = auth
        self._transport = transport
        self._discovery: dict[str, Any] | None = None
        self._discovered_at = 0.0

    @property
    def enabled(self) -> bool:
        return self.settings.oidc_configured

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=8.0, transport=self._transport, follow_redirects=False)

    async def discovery(self) -> dict[str, Any]:
        if self._discovery is not None and time.time() - self._discovered_at < DISCOVERY_TTL:
            return self._discovery
        url = self.settings.oidc_issuer.rstrip("/") + "/.well-known/openid-configuration"
        try:
            async with self._client() as client:
                response = await client.get(url)
                response.raise_for_status()
                document = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise OidcFailure(
                "onbereikbaar", f"OIDC-discovery mislukt: {type(exc).__name__}"
            ) from exc
        if not isinstance(document, dict) or not _same_issuer(
            str(document.get("issuer", "")), self.settings.oidc_issuer
        ):
            raise OidcFailure("onbereikbaar", "OIDC-discovery gaf een andere issuer terug")
        for key in ("authorization_endpoint", "token_endpoint"):
            if not str(document.get(key, "")).startswith(("https://", "http://")):
                raise OidcFailure("onbereikbaar", f"OIDC-discovery mist {key}")
        self._discovery = document
        self._discovered_at = time.time()
        return document

    async def authorization_url(self, return_to: str) -> tuple[str, str]:
        """Return the provider URL to redirect to and the signed flow cookie value."""
        document = await self.discovery()
        state = secrets.token_urlsafe(24)
        nonce = secrets.token_urlsafe(24)
        verifier = secrets.token_urlsafe(48)
        challenge = _b64url(hashlib.sha256(verifier.encode("ascii")).digest())
        flow = json.dumps(
            {
                "state": state,
                "nonce": nonce,
                "verifier": verifier,
                "iat": int(time.time()),
                "next": safe_return_path(return_to),
            },
            separators=(",", ":"),
        ).encode("utf-8")
        query = urlencode(
            {
                "response_type": "code",
                "client_id": self.settings.oidc_client_id,
                "redirect_uri": self.settings.oidc_redirect_uri,
                "scope": SCOPES,
                "state": state,
                "nonce": nonce,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            }
        )
        return f"{document['authorization_endpoint']}?{query}", self.auth.sign(flow)

    def read_flow(self, cookie: str | None, state: str | None) -> dict[str, Any]:
        raw = self.auth.unsign(cookie) if cookie else None
        if raw is None:
            raise OidcFailure("verlopen", "Aanmeldsessie ontbreekt of is ongeldig")
        try:
            flow = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError) as exc:
            raise OidcFailure("verlopen", "Aanmeldsessie is onleesbaar") from exc
        if not isinstance(flow, dict) or int(flow.get("iat", 0)) + FLOW_MAX_AGE < time.time():
            raise OidcFailure("verlopen", "Aanmeldsessie is verlopen")
        expected = str(flow.get("state", ""))
        if not state or not expected or not secrets.compare_digest(expected, state):
            raise OidcFailure("verlopen", "State komt niet overeen")
        return flow

    async def complete(self, code: str, flow: dict[str, Any]) -> OidcIdentity:
        document = await self.discovery()
        try:
            async with self._client() as client:
                response = await client.post(
                    str(document["token_endpoint"]),
                    data={
                        "grant_type": "authorization_code",
                        "code": code,
                        "redirect_uri": self.settings.oidc_redirect_uri,
                        "code_verifier": str(flow["verifier"]),
                        "client_id": self.settings.oidc_client_id,
                        "client_secret": self.settings.oidc_client_secret or "",
                    },
                    headers={"Accept": "application/json"},
                )
                if response.status_code != 200:
                    raise OidcFailure(
                        "mislukt", f"Tokenuitwisseling gaf HTTP {response.status_code}"
                    )
                tokens = response.json()
                claims = self._id_token_claims(
                    str(tokens.get("id_token", "")), str(flow.get("nonce", ""))
                )
                groups = claims.get("groups")
                if (
                    not isinstance(groups, list)
                    and tokens.get("access_token")
                    and document.get("userinfo_endpoint")
                ):
                    info = await client.get(
                        str(document["userinfo_endpoint"]),
                        headers={"Authorization": f"Bearer {tokens['access_token']}"},
                    )
                    if info.status_code == 200 and isinstance(info.json(), dict):
                        groups = info.json().get("groups")
        except httpx.HTTPError as exc:
            raise OidcFailure(
                "onbereikbaar",
                f"Verbinding met de identiteitsprovider mislukt: {type(exc).__name__}",
            ) from exc
        except ValueError as exc:
            raise OidcFailure("mislukt", "Onleesbaar antwoord van de identiteitsprovider") from exc

        group_list = tuple(str(group) for group in groups) if isinstance(groups, list) else ()
        username = str(claims.get("preferred_username") or claims.get("email") or claims["sub"])
        identity = OidcIdentity(
            subject=str(claims["sub"]),
            username=username,
            name=str(claims.get("name") or username),
            groups=group_list,
        )
        allowed = set(self.settings.oidc_allowed_group_list)
        if not allowed.intersection(identity.groups):
            raise OidcFailure("geweigerd", f"{username} zit niet in een toegestane groep")
        return identity

    def _id_token_claims(self, id_token: str, nonce: str) -> dict[str, Any]:
        parts = id_token.split(".")
        if len(parts) != 3:
            raise OidcFailure("mislukt", "Geen geldig ID-token ontvangen")
        try:
            claims = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
        except (ValueError, UnicodeDecodeError) as exc:
            raise OidcFailure("mislukt", "ID-token is onleesbaar") from exc
        if not isinstance(claims, dict):
            raise OidcFailure("mislukt", "ID-token is onleesbaar")
        now = time.time()
        audience = claims.get("aud")
        audiences = audience if isinstance(audience, list) else [audience]
        checks = {
            "issuer": _same_issuer(str(claims.get("iss", "")), self.settings.oidc_issuer),
            "audience": self.settings.oidc_client_id in audiences
            and (len(audiences) == 1 or claims.get("azp") == self.settings.oidc_client_id),
            "expiry": isinstance(claims.get("exp"), int | float)
            and claims["exp"] + CLOCK_SKEW > now,
            "nonce": bool(nonce) and secrets.compare_digest(str(claims.get("nonce", "")), nonce),
            "subject": isinstance(claims.get("sub"), str) and bool(claims.get("sub")),
        }
        failed = [name for name, ok in checks.items() if not ok]
        if failed:
            raise OidcFailure("mislukt", f"ID-token afgewezen: {', '.join(failed)}")
        return claims
