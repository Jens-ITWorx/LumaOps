"""Application dependency container and lifecycle orchestration."""

from __future__ import annotations

from dataclasses import dataclass

from .auth import AuthManager
from .config import Settings
from .connectors.mock import MockOpenRGBAdapter
from .connectors.openrgb import OpenRGBAdapter
from .connectors.registry import ConnectorRegistry
from .database import Database
from .events import EventBus
from .oidc import OidcClient
from .repository import Repository
from .secrets import SecretStore
from .services.automations import AutomationService
from .services.backups import BackupService
from .services.commands import CommandService
from .services.diagnostics import DiagnosticsService
from .services.health import HealthService
from .services.inventory import InventoryService
from .services.resources import ResourceService
from .services.scenes import SceneService
from .services.setup import SetupService


@dataclass(slots=True)
class AppContext:
    settings: Settings
    database: Database
    repository: Repository
    secrets: SecretStore
    auth: AuthManager
    oidc: OidcClient
    events: EventBus
    registry: ConnectorRegistry
    inventory: InventoryService
    commands: CommandService
    resources: ResourceService
    scenes: SceneService
    automations: AutomationService
    setup: SetupService
    health: HealthService
    backups: BackupService
    diagnostics: DiagnosticsService

    async def start(self) -> None:
        self.database.initialize()
        await self.inventory.initialize()
        # Perform one complete inventory and desired-state reconciliation before the
        # connector monitor starts. Starting both paths concurrently can produce
        # duplicate restores and briefly expose stale hardware state as ready.
        await self.inventory.sync_all()
        await self.registry.start()
        await self.automations.start()

    async def stop(self) -> None:
        await self.automations.stop()
        await self.registry.stop()


def build_context(settings: Settings) -> AppContext:
    for path in (
        settings.config_dir,
        settings.openrgb_config_dir,
        settings.data_dir,
        settings.logs_dir,
    ):
        path.mkdir(parents=True, exist_ok=True)
    database = Database(settings)
    database.initialize()
    connector = (
        MockOpenRGBAdapter() if settings.connector_mode == "mock" else OpenRGBAdapter(settings)
    )
    registry = ConnectorRegistry([connector])
    events = EventBus()
    inventory = InventoryService(database, registry, events)
    commands = CommandService(settings, database, registry, inventory, events)
    inventory.set_reconcile_callback(commands.restore_connector)
    resources = ResourceService(database)
    scenes = SceneService(database, commands, inventory, resources)
    automations = AutomationService(database, commands, scenes)
    health = HealthService(settings, database, registry)
    auth = AuthManager(settings)
    return AppContext(
        settings=settings,
        database=database,
        repository=Repository(database),
        secrets=SecretStore(settings),
        auth=auth,
        oidc=OidcClient(settings, auth),
        events=events,
        registry=registry,
        inventory=inventory,
        commands=commands,
        resources=resources,
        scenes=scenes,
        automations=automations,
        setup=SetupService(settings, database, registry),
        health=health,
        backups=BackupService(database),
        diagnostics=DiagnosticsService(settings, database, health, inventory),
    )
