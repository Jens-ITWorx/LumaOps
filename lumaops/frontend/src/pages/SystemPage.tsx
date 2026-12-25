import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Command, Page } from "../api/types";
import { ErrorPanel, LoadingGrid } from "../components/ui";
import { formatNumber, formatRelative, plural } from "../lib/format";
import { deviceLabel, useDeviceGroupsQuery, useInventory, useSystemQuery } from "../lib/inventory";
import { useNow } from "../lib/live";
import { componentLabel, healthIssues, statusInfo } from "../lib/status";

/** One answer first (does everything work?), then the proof per part. */
export function SystemPage() {
  const now = useNow(60_000);
  const system = useSystemQuery();
  const { devices } = useInventory();
  const groupQuery = useDeviceGroupsQuery();
  const commands = useQuery({ queryKey: ["commands", "latest"], queryFn: () => api<Page<Command>>("/api/v1/commands?limit=1") });

  if (system.isLoading) return <LoadingGrid count={4} />;
  if (!system.data) return <ErrorPanel error={system.error} retry={() => void system.refetch()} />;
  const status = system.data;
  const issues = healthIssues(status.health.components);
  const warnings = status.warnings ?? [];
  const groups = Array.isArray(groupQuery.data) ? groupQuery.data : [];
  const grouped = new Set(groups.flatMap((group) => group.devices.map((device) => device.id)));
  const missing = devices.filter((device) => !device.online && !device.hidden);
  // The list below shows a memory kit as one row; the sentence counts the same rows.
  const units = [...groups.map((group) => group.devices.some((device) => device.online)), ...devices.filter((device) => !device.hidden && !grouped.has(device.id)).map((device) => device.online)];
  const reachable = units.filter(Boolean).length;
  const latest = commands.data?.items?.[0];
  const title = system.isError ? "Niet bereikbaar" : status.emergency_stop ? "Noodstop actief" : issues.length ? "Aandacht nodig" : "Alles werkt";

  return (
    <div className="view view--flush">
      <h1>{title}</h1>
      <p className="lead">
        {units.length ? `${reachable} van de ${plural(units.length, "apparaat is", "apparaten zijn")} bereikbaar.` : "Er zijn nog geen apparaten gevonden."}
        {missing.length === 1 ? ` ${deviceLabel(missing[0]!)} is niet aangesloten.` : missing.length ? ` ${missing.length} apparaten zijn niet aangesloten.` : ""}
      </p>

      {warnings.length ? (
        <ul className="rows rows--alert" aria-label="Waarschuwingen">
          {warnings.map((warning) => <li className="row" key={warning.id}><b>{warning.title}</b><span>{warning.message}</span><em>{formatRelative(warning.created_at, now)}</em></li>)}
        </ul>
      ) : null}

      <ul className="rows" aria-label="Onderdelen">
        {groups.map((group) => (
          <li key={group.id}><Link className="row" to={`/device-groups/${group.id}`}><b>{group.name}</b><span>{plural(group.module_count, "module", "modules")}, {formatNumber(group.led_count)} leds</span><em className={group.online_count < group.module_count ? "text-signal" : undefined}>{group.online_count === group.module_count ? "Online" : `${group.online_count} van ${group.module_count} online`}</em></Link></li>
        ))}
        {devices.filter((device) => !device.hidden && !grouped.has(device.id)).map((device) => (
          <li key={device.id}><Link className="row" to={`/devices/${device.id}`}><b>{deviceLabel(device)}</b><span>{formatNumber(device.led_count)} leds{device.zones.length > 1 ? ` over ${device.zones.length} zones` : ""}{device.read_only ? ", alleen lezen" : device.blocked ? ", geblokkeerd" : ""}</span><em className={device.online ? undefined : "row__note"}>{device.online ? "Online" : "Niet aangesloten"}</em></Link></li>
        ))}
        {Object.entries(status.health.components).map(([key, component]) => (
          <li className="row" key={key}><b>{componentLabel(key)}</b><span>{component.message}</span><em className={component.status === "degraded" || component.status === "unhealthy" ? "text-signal" : undefined}>{statusInfo(component.status).label}</em></li>
        ))}
        {commands.data ? (
          <li><Link className="row" to="/activity"><b>Opdrachten</b><span>{plural(commands.data.total, "opdracht", "opdrachten")} verstuurd{latest ? `, de laatste ${formatRelative(latest.created_at, now)}` : ""}</span><em className={latest?.status === "failed" ? "text-signal" : undefined}>{latest ? `Laatste ${statusInfo(latest.status).label.toLowerCase()}` : "Nog geen"}</em></Link></li>
        ) : null}
      </ul>
    </div>
  );
}
