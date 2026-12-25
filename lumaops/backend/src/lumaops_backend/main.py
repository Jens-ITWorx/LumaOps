"""FastAPI application entry point."""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

import uvicorn
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .api.router import api
from .application import AppContext, build_context
from .config import Settings, get_settings
from .errors import LumaOpsError
from .logging_config import configure_logging, request_id_context

LOGGER = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    app_context = build_context(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.context = app_context
        await app_context.start()
        try:
            yield
        finally:
            await app_context.stop()

    app = FastAPI(
        title="LumaOps API",
        description="Lokaal OpenRGB- en smart-lightingbeheer",
        version=__version__,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )
    app.state.context = app_context

    if settings.cors_origin_list:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(settings.cors_origin_list),
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=[
                "Authorization",
                "Content-Type",
                "Idempotency-Key",
                "X-CSRF-Token",
                "X-Request-ID",
            ],
        )

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        supplied = request.headers.get("x-request-id", "")
        request_id = supplied if supplied and len(supplied) <= 128 else str(uuid.uuid4())
        request.state.request_id = request_id
        token = request_id_context.set(request_id)
        try:
            response = await call_next(request)
            response.headers["X-Request-ID"] = request_id
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["Referrer-Policy"] = "no-referrer"
            response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
            )
            if request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.url.path.startswith(
                "/api/v1/"
            ):
                try:
                    _audit_api_mutation(app_context, request, response, request_id)
                except Exception:
                    LOGGER.exception("mutation_audit_failed")
            return response
        finally:
            request_id_context.reset(token)

    @app.exception_handler(LumaOpsError)
    async def lumaops_error(request: Request, exc: LumaOpsError) -> JSONResponse:
        return error_response(
            request,
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            details=exc.details,
            recovery=exc.recovery,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        return error_response(
            request,
            status_code=422,
            code="validation_error",
            message="De aanvraag bevat ongeldige gegevens.",
            details={"fields": serializable_validation_errors(exc)},
        )

    @app.exception_handler(ValueError)
    async def value_error(request: Request, exc: ValueError) -> JSONResponse:
        return error_response(
            request,
            status_code=422,
            code="invalid_value",
            message=str(exc),
        )

    @app.exception_handler(Exception)
    async def unhandled_error(request: Request, exc: Exception) -> JSONResponse:
        LOGGER.exception("unhandled_request_error", extra={"error_category": type(exc).__name__})
        return error_response(
            request,
            status_code=500,
            code="internal_error",
            message="Er ging intern iets mis.",
            recovery=["Probeer opnieuw en gebruik de request-id bij diagnostiek."],
        )

    @app.get("/health/live", include_in_schema=False)
    async def live() -> dict[str, str]:
        return {"status": "alive"}

    @app.get("/health/ready", include_in_schema=False)
    async def ready(request: Request) -> JSONResponse:
        context: AppContext = request.app.state.context
        is_ready = context.health.ready()
        return JSONResponse(
            {"status": "ready" if is_ready else "not_ready"}, status_code=200 if is_ready else 503
        )

    @app.get("/health/container", include_in_schema=False)
    async def container_health(request: Request) -> JSONResponse:
        context: AppContext = request.app.state.context
        report = await context.health.detailed()
        status_code = 503 if report["status"] == "unhealthy" else 200
        return JSONResponse(report, status_code=status_code)

    app.include_router(api)

    assets = settings.static_dir / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False, response_model=None)
    async def spa(full_path: str) -> FileResponse | JSONResponse:
        del full_path
        index = settings.static_dir / "index.html"
        if index.is_file():
            # The page names the hashed asset files of the current build: the browser must ask again
            # after every deploy instead of keeping an old copy that still points at the previous build.
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return JSONResponse(
            {
                "name": "LumaOps",
                "status": "backend-only",
                "message": "De frontendbuild is niet aanwezig in STATIC_DIR.",
                "api_docs": "/api/docs",
            },
            status_code=503,
        )

    return app


def _audit_api_mutation(
    context: AppContext, request: Request, response: Response, request_id: str
) -> None:
    """Record every state-changing API request without persisting request bodies or secrets."""
    segments = [segment for segment in request.url.path.split("/") if segment]
    resource_type = segments[2] if len(segments) > 2 else "api"
    resource_id = segments[3] if len(segments) > 3 else None
    route = request.scope.get("route")
    route_name = getattr(route, "name", None)
    actor_name = "anonymous"
    try:
        actor_name = context.auth.require(request)
    except LumaOpsError:
        actor_name = "anonymous"
    context.repository.audit(
        request_id=request_id,
        actor=actor_name,
        action=f"api.{route_name or request.method.lower()}",
        resource_type=resource_type,
        resource_id=resource_id,
        outcome="succeeded" if response.status_code < 400 else "failed",
        detail={
            "method": request.method,
            "path": getattr(route, "path", request.url.path),
            "status_code": response.status_code,
        },
    )


def error_response(
    request: Request,
    *,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, Any] | None = None,
    recovery: list[str] | None = None,
) -> JSONResponse:
    request_id = getattr(request.state, "request_id", "-")
    return JSONResponse(
        {
            "error": {
                "code": code,
                "message": message,
                "request_id": request_id,
                "details": details or {},
                "recovery": recovery or [],
            }
        },
        status_code=status_code,
        headers={"X-Request-ID": request_id},
    )


def serializable_validation_errors(exc: RequestValidationError) -> list[dict[str, Any]]:
    fields: list[dict[str, Any]] = []
    for error in exc.errors():
        field = dict(error)
        if context := field.get("ctx"):
            field["ctx"] = {key: str(value) for key, value in context.items()}
        fields.append(field)
    return fields


def run() -> None:
    settings = get_settings()
    uvicorn.run(
        "lumaops_backend.main:create_app",
        factory=True,
        host=settings.app_host,
        port=settings.app_port,
        log_config=None,
        proxy_headers=bool(settings.trusted_proxy_list),
        forwarded_allow_ips=",".join(settings.trusted_proxy_list),
    )


if __name__ == "__main__":
    run()
