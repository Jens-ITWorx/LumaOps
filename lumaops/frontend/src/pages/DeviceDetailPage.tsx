import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api, mutationId } from "../api/client";
import type { Device, DeviceState } from "../api/types";
import { DeviceArtFor, artKind } from "../components/DeviceArt";
import { Leds } from "../components/LightTable";
import { RgbControlPanel } from "../components/RgbControlPanel";
import { RgbZoneControls } from "../components/RgbZoneControls";
import { useToast } from "../components/Toast";
import { Button, Card, CardHeader, ErrorPanel, LoadingGrid, PageHeader } from "../components/ui";
import { useInventory } from "../lib/inventory";
import { ledColors } from "../lib/table";
import { useI18n } from "../lib/i18n";
import { formatDate } from "../lib/utils";

export function DeviceDetailPage() {
  const { text } = useI18n();
  const { deviceId = "" } = useParams();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const query = useQuery({
    queryKey: ["device", deviceId],
    queryFn: () => api<Device>(`/api/v1/devices/${deviceId}`),
  });

  const command = useMutation({
    mutationFn: (state: DeviceState) => api(`/api/v1/devices/${deviceId}/state`, {
      method: "POST",
      headers: { "Idempotency-Key": mutationId() },
      body: JSON.stringify({ state }),
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["device", deviceId] });
      void queryClient.invalidateQueries({ queryKey: ["device-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["system"] });
    },
    onError: (error) => notify(error instanceof Error ? error.message : "Opdracht mislukt.", "danger"),
  });
  const patch = useMutation({
    mutationFn: (value: Record<string, unknown>) => api<Device>(`/api/v1/devices/${deviceId}`, {
      method: "PATCH",
      body: JSON.stringify(value),
    }),
    onSuccess: (data) => {
      queryClient.setQueryData(["device", deviceId], data);
      notify("Apparaatinstelling opgeslagen.");
    },
  });
  const identify = useMutation({
    mutationFn: () => api(`/api/v1/devices/${deviceId}/identify`, { method: "POST" }),
    onSuccess: () => notify("Identificatie afgerond."),
  });
  const zoneCommand = useMutation({
    mutationFn: ({ zoneIndex: targetZone, state }: { zoneIndex: number; state: DeviceState }) =>
      api(`/api/v1/devices/${deviceId}/zones/${targetZone}/state`, {
        method: "POST",
        headers: { "Idempotency-Key": mutationId() },
        body: JSON.stringify({ state }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["device", deviceId] });
      void queryClient.invalidateQueries({ queryKey: ["device-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["system"] });
      notify("Aura-zone bijgewerkt.");
    },
    onError: (error) => notify(error instanceof Error ? error.message : "Aura-zone kon niet worden bijgewerkt.", "danger"),
  });

  if (query.isLoading) return <LoadingGrid count={3} />;
  if (query.error || !query.data) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  const device = query.data;

  return <>
    <Link className="back-link" to="/devices">Terug naar apparaten</Link>
    <PageHeader
      title={device.alias || device.name}
      description={[device.vendor, device.model, device.location].filter(Boolean).join(", ")}
      actions={<>
        <Button variant="secondary" onClick={() => identify.mutate()} busy={identify.isPending}>{text("Identificeren", "Identify")}</Button>
        <Button variant="ghost" onClick={() => patch.mutate({ favorite: !device.favorite })}>{text("Favoriet", "Favorite")}</Button>
      </>}
    />
    {artKind(device)
      ? device.device_type === "motherboard" ? <BoardArt device={device} /> : <DeviceArtFor device={device} className="detail-art" />
      : <div className="detail-light"><Leds colors={ledColors(device.online ? device.state : undefined, device.led_count || 1)} /></div>}
    <p className="detail-status">{device.online ? "Online" : "Niet aangesloten"}, laatst gezien {formatDate(device.last_detected_at)}{device.read_only ? ". Alleen lezen" : ""}{device.blocked ? ". Geblokkeerd" : ""}{device.experimental ? ". Experimentele ondersteuning" : ""}.</p>
    <div className="detail-grid">
      <RgbControlPanel
        targetKey={device.id}
        capabilities={device.capabilities}
        state={device.state}
        modes={device.modes}
        pending={command.isPending}
        disabled={!device.online || device.read_only || device.blocked}
        onApply={(state) => command.mutate(state)}
      />
      <div className="detail-side">
        <Card><CardHeader title="Eigenschappen" /><dl className="properties"><div><dt>Aangestuurd via</dt><dd>{device.owner === "openrgb" ? "OpenRGB" : device.owner}</dd></div><div><dt>Aansluiting</dt><dd>{device.location || "Niet bekend"}</dd></div><div><dt>Leds</dt><dd>{device.led_count}{device.zones?.length > 1 ? ` in ${device.zones.length} zones` : ""}</dd></div><div><dt>Firmware</dt><dd>{device.firmware_version || "Niet gemeld"}</dd></div><div><dt>Serienummer</dt><dd>{realSerial(device.serial) ?? "Niet gemeld"}</dd></div></dl></Card>
        <Card><CardHeader title="Beheerbeleid" description="Voorkom onbedoelde globale of wijzigende acties." /><div className="switch-list"><Toggle label="Favoriet" checked={device.favorite} onChange={(value) => patch.mutate({ favorite: value })} /><Toggle label="Verbergen" checked={device.hidden} onChange={(value) => patch.mutate({ hidden: value })} /><Toggle label="Alleen lezen" checked={device.read_only} onChange={(value) => patch.mutate({ read_only: value })} /><Toggle label="Blokkeren" checked={device.blocked} onChange={(value) => patch.mutate({ blocked: value })} danger /></div></Card>
      </div>
    </div>

    {device.capabilities.per_zone && device.zones.length ? <section className="section-block">
      <div className="section-heading"><div><h2>Per zone</h2><p>Geef elke zone een eigen kleur of patroon. Een effect hierboven geldt altijd voor het hele apparaat.</p></div></div>
      <RgbZoneControls
        targetKey={device.id}
        zones={device.zones}
        state={device.state}
        pendingZone={zoneCommand.isPending ? zoneCommand.variables?.zoneIndex : undefined}
        disabled={!device.online || device.read_only || device.blocked}
        onApply={(zoneIndex, state) => zoneCommand.mutate({ zoneIndex, state })}
      />
    </section> : null}
  </>;
}

function Toggle({ label, checked, onChange, danger = false }: { label: string; checked: boolean; onChange: (value: boolean) => void; danger?: boolean }) {
  return <label className={`switch-row ${danger ? "switch-row--danger" : ""}`}><span>{label}</span><input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i /></label>;
}

/** Some controllers report a fixed counting placeholder instead of a serial; that identifies nothing. */
function realSerial(serial: string | null | undefined): string | null {
  const value = serial?.trim();
  if (!value || /^(0123456789|9876543210|0+|1234567890)$/.test(value)) return null;
  return value;
}

/** A board drawn with the memory that sits in it, when this installation has only this one board. */
function BoardArt({ device }: { device: Device }) {
  const { devices } = useInventory();
  const single = devices.filter((item) => item.device_type === "motherboard").length === 1;
  return <DeviceArtFor device={device} className="detail-art" memory={single ? devices.filter((item) => item.device_type === "dram" && !item.hidden) : undefined} />;
}
