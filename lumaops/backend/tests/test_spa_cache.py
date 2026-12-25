from __future__ import annotations

from fastapi.testclient import TestClient

from lumaops_backend.config import Settings
from lumaops_backend.main import create_app


def test_page_is_revalidated_after_every_deploy(settings: Settings) -> None:
    settings.static_dir.mkdir(parents=True, exist_ok=True)
    (settings.static_dir / "index.html").write_text("<!doctype html><title>LumaOps</title>", encoding="utf-8")
    with TestClient(create_app(settings)) as client:
        for path in ("/", "/devices/abc"):
            response = client.get(path)
            assert response.status_code == 200
            assert response.headers["cache-control"] == "no-cache"
