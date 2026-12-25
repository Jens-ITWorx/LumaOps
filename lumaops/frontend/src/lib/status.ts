/**
 * One meaning per status, everywhere. Tone maps onto the restricted palette:
 * "live" (cyan, system ok), "focus" (amber, active/selected), "warn" (signal, hollow),
 * "fail" (signal, filled), "idle" (neutral). Never colour alone: every tone has a label.
 */
export type Tone = "live" | "focus" | "warn" | "fail" | "idle";

const labels: Record<string, { label: string; tone: Tone }> = {
  succeeded: { label: "Geslaagd", tone: "live" },
  completed: { label: "Voltooid", tone: "live" },
  healthy: { label: "Gezond", tone: "live" },
  queued: { label: "In wachtrij", tone: "idle" },
  running: { label: "Bezig", tone: "focus" },
  partial: { label: "Gedeeltelijk", tone: "warn" },
  skipped: { label: "Overgeslagen", tone: "idle" },
  rolled_back: { label: "Teruggedraaid", tone: "warn" },
  degraded: { label: "Beperkt", tone: "warn" },
  warning: { label: "Waarschuwing", tone: "warn" },
  failed: { label: "Mislukt", tone: "fail" },
  error: { label: "Fout", tone: "fail" },
  unhealthy: { label: "Ongezond", tone: "fail" },
  denied: { label: "Geweigerd", tone: "fail" },
  info: { label: "Info", tone: "idle" },
  unknown: { label: "Onbekend", tone: "idle" },
};

export function statusInfo(status: string | null | undefined): { label: string; tone: Tone } {
  if (!status) return labels.unknown!;
  return labels[status] ?? { label: status, tone: "idle" };
}

const actions: Record<string, string> = {
  set_state: "Toestand gewijzigd",
  "device.set_state": "Apparaattoestand gewijzigd",
  "device_group.set_state": "RAM-groep gewijzigd",
  "device.update": "Apparaatbeleid gewijzigd",
  "device.resize_zone": "Zonegrootte gewijzigd",
  "api.set_device_state": "Licht van een apparaat ingesteld",
  "api.set_device_zone_state": "Licht van een zone ingesteld",
  "api.set_device_group_state": "Licht van het geheugen ingesteld",
  "api.set_group_state": "Licht van een groep ingesteld",
  "api.patch_device": "Apparaat aangepast",
  "api.identify_device": "Apparaat laten knipperen",
  "api.rescan_devices": "Apparaten gezocht",
  "api.all_off": "Alles uitgezet",
  "api.emergency_stop": "Noodstop geactiveerd",
  "api.clear_emergency_stop": "Noodstop vrijgegeven",
  "api.create_room": "Kamer gemaakt",
  "api.update_room": "Kamer aangepast",
  "api.delete_room": "Kamer verwijderd",
  "api.create_group": "Groep gemaakt",
  "api.update_group": "Groep aangepast",
  "api.delete_group": "Groep verwijderd",
  "api.create_scene": "Scène gemaakt",
  "api.capture_scene": "Scène bewaard",
  "api.import_scene": "Scène geïmporteerd",
  "api.update_scene": "Scène aangepast",
  "api.delete_scene": "Scène verwijderd",
  "api.apply_scene": "Scène gestart",
  "api.duplicate_scene": "Scène gedupliceerd",
  "api.create_automation": "Planning gemaakt",
  "api.update_automation": "Planning aangepast",
  "api.delete_automation": "Planning verwijderd",
  "api.run_automation": "Planning getest",
  "api.create_backup": "Back-up gemaakt",
  "api.restore_backup": "Back-up teruggezet",
  "api.login": "Aangemeld",
  "api.logout": "Afgemeld",
  "api.inspect_setup": "Systeem gecontroleerd",
  "api.complete_setup": "Configuratie afgerond",
  "api.discovery": "Netwerk doorzocht",
  "api.test_connector": "Verbinding getest",
};

/** Known actions get Dutch labels; unknown ones are shown verbatim (never guessed). */
export function actionLabel(action: string): string {
  return actions[action] ?? action;
}

const triggers: Record<string, string> = { manual: "Handmatig", time: "Gepland", schedule: "Gepland" };

export function triggerLabel(type: unknown): string {
  return typeof type === "string" ? triggers[type] ?? type : "Handmatig";
}

const componentNames: Record<string, string> = {
  database: "Database",
  storage: "Opslag",
  openrgb_process: "OpenRGB-proces",
  "openrgb-mock": "OpenRGB (mock)",
  openrgb: "OpenRGB SDK",
  "openrgb-local": "OpenRGB SDK",
};

export function componentLabel(key: string): string {
  return componentNames[key] ?? key;
}

/** Health components that are degraded or unhealthy. "unknown" is not a problem the user can act on. */
export function healthIssues(components: Record<string, { status: string; message: string }> | undefined) {
  return Object.entries(components ?? {})
    .filter(([, component]) => component.status === "degraded" || component.status === "unhealthy")
    .map(([key, component]) => ({ key, label: componentLabel(key), status: component.status, message: component.message }));
}

/** Human, Dutch error text; network failures get an actionable message. */
export function describeError(error: unknown, fallback = "Onbekende fout"): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : fallback;
  return /failed to fetch|networkerror|load failed/i.test(raw) ? "De LumaOps-server is niet bereikbaar. Controleer of de container draait." : raw;
}

export type EffectiveHealth = "healthy" | "partial" | "degraded" | "unhealthy" | "unknown";

/**
 * The backend reports "degraded" as soon as one component is merely unknown (e.g. no supervisor
 * PID file). That is not something to warn about: it becomes a neutral "partial".
 */
export function effectiveHealth(health: { status: string; components: Record<string, { status: string; message: string }> } | undefined): EffectiveHealth {
  if (!health) return "unknown";
  if (health.status === "degraded" && !healthIssues(health.components).length) return "partial";
  return health.status === "healthy" || health.status === "degraded" || health.status === "unhealthy" ? health.status : "unknown";
}
