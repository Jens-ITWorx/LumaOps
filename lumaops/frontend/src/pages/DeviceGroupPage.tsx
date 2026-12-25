import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/client";
import type { DeviceGroup, DeviceState } from "../api/types";
import { ledColors, memorySlot } from "../lib/table";
import { DeviceArt, memoryModules } from "../components/DeviceArt";
import { Leds } from "../components/LightTable";
import { DeviceCard } from "../components/DeviceCard";
import { RgbControlPanel } from "../components/RgbControlPanel";
import { useToast } from "../components/Toast";
import { ErrorPanel, LoadingGrid, PageHeader } from "../components/ui";

export function DeviceGroupPage() {
  const { groupId = "" } = useParams();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const query = useQuery({
    queryKey: ["device-group", groupId],
    queryFn: () => api<DeviceGroup>(`/api/v1/device-groups/${groupId}`),
  });
  const command = useMutation({
    mutationFn: (state: DeviceState) => api<{ status: string; results: Array<{ status: string }> }>(`/api/v1/device-groups/${groupId}/state`, {
      method: "POST",
      body: JSON.stringify({ state }),
    }),
    onSuccess: (result) => {
      const failed = result.results.filter((item) => item.status === "failed").length;
      notify(failed ? `${failed} RAM-modules konden niet worden bijgewerkt.` : "RAM-groep bijgewerkt.", failed ? "danger" : "success");
      void queryClient.invalidateQueries({ queryKey: ["device-group", groupId] });
      void queryClient.invalidateQueries({ queryKey: ["device-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["devices"] });
      void queryClient.invalidateQueries({ queryKey: ["system"] });
    },
    onError: (error) => notify(error instanceof Error ? error.message : "RAM-groepsopdracht mislukt.", "danger"),
  });

  if (query.isLoading) return <LoadingGrid count={3} />;
  if (query.error || !query.data) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  const group = query.data;
  const disabled = group.online_count === 0 || group.devices.every((device) => device.read_only || device.blocked);

  return <>
    <Link className="back-link" to="/devices">Terug naar apparaten</Link>
    <PageHeader
      title={group.name}
      description={`${group.vendor ?? "RAM"}, ${group.module_count} fysieke modules met samen ${group.led_count} leds`}
    />
    {group.devices.length && group.devices.every((device) => device.device_type === "dram")
      ? <DeviceArt kind="memory" className="detail-art" colors={[]} {...memoryModules(group.devices)} />
      : <div className="detail-light"><Leds colors={group.devices.flatMap((device) => ledColors(device.online ? device.state : undefined, device.led_count))} /></div>}
    <p className="detail-status">{group.online_count} van {group.module_count} modules online{group.mixed ? ", verschillend ingesteld" : ""}.</p>
    <div className="detail-grid device-group-overview">
      <RgbControlPanel
        targetKey={group.id}
        capabilities={group.capabilities}
        state={group.state}
        modes={group.modes}
        pending={command.isPending}
        disabled={disabled}
        onApply={(state) => command.mutate(state)}
      />
      <div className="group-summary">
        <strong>{group.module_count} modules</strong>
        <span>Groepsopdrachten worden afzonderlijk bevestigd en blijvend opgeslagen per fysieke module.</span>
      </div>
    </div>
    <section className="section-block">
      <div className="section-heading"><div><h2>Modules</h2><p>Open een module om kleur, effect en overige mogelijkheden uitsluitend daarop toe te passen.</p></div></div>
      <div className="devices">
        {group.devices.map((device, index) => <DeviceCard device={device} moduleLabel={`${memorySlot(device.location) ? `Slot ${memorySlot(device.location)}` : `Module ${index + 1}`}, ${moduleAddress(device.location)}`} key={device.id} />)}
      </div>
    </section>
  </>;
}

function moduleAddress(location: string | null) {
  const address = location?.match(/address (0x[0-9a-f]+)/i)?.[1];
  return address?.toUpperCase() ?? "onbekend adres";
}
