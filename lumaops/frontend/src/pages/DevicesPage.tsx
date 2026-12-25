import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "../api/client";
import type { Device, DeviceGroup } from "../api/types";
import { DeviceCard } from "../components/DeviceCard";
import { DeviceGroupCard } from "../components/DeviceGroupCard";
import { useToast } from "../components/Toast";
import { Button, EmptyState, ErrorPanel, Input, LoadingGrid, PageHeader } from "../components/ui";
import { formatNumber, plural } from "../lib/format";
import { useDeviceGroupsQuery, useInventory, useRoomsQuery } from "../lib/inventory";
import { cn } from "../lib/utils";

type InventoryEntry = { kind: "device"; device: Device } | { kind: "group"; group: DeviceGroup };
type StatusFilter = "all" | "online" | "offline" | "restricted";

const statusFilters: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "Alle" },
  { id: "online", label: "Online" },
  { id: "offline", label: "Offline" },
  { id: "restricted", label: "Beperkt" },
];

export function DevicesPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [room, setRoom] = useState("*");
  const { query, devices, figures } = useInventory();
  // With one mainboard, the memory drawn in its slots is the memory of this installation.
  const boards = devices.filter((device) => device.device_type === "motherboard").length;
  const memory = devices.filter((device) => device.device_type === "dram" && !device.hidden);
  const groups = useDeviceGroupsQuery();
  const rooms = useRoomsQuery();
  const roomList = Array.isArray(rooms.data) ? rooms.data : [];
  const rescan = useMutation({ mutationFn: () => api("/api/v1/devices/rescan", { method: "POST" }), onSuccess: () => { notify("Apparaatscan afgerond."); void queryClient.invalidateQueries({ queryKey: ["devices"] }); void queryClient.invalidateQueries({ queryKey: ["device-groups"] }); }, onError: (error) => notify(error instanceof Error ? error.message : "Scan mislukt.", "danger") });

  const entries = useMemo(() => {
    const groupList = Array.isArray(groups.data) ? groups.data : [];
    const groupedIds = new Set(groupList.flatMap((group) => group.devices.map((device) => device.id)));
    return [
      ...groupList.map((group): InventoryEntry => ({ kind: "group", group })),
      ...devices.filter((device) => !device.hidden && !groupedIds.has(device.id)).map((device): InventoryEntry => ({ kind: "device", device })),
    ];
  }, [devices, groups.data]);

  const filtered = useMemo(() => {
    const searchTerm = search.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
      const members = entry.kind === "device" ? [entry.device] : entry.group.devices;
      const item = entry.kind === "device" ? entry.device : entry.group;
      const searchable = `${entry.kind === "device" ? entry.device.alias ?? "" : "RAM geheugen modules"} ${item.name} ${item.vendor ?? ""} ${item.model ?? ""} ${members.map((member) => member.room_name ?? "").join(" ")}`.toLocaleLowerCase();
      if (searchTerm && !searchable.includes(searchTerm)) return false;
      if (room !== "*" && !members.some((member) => (room === "" ? member.room_id == null : member.room_id === room))) return false;
      if (status === "online") return item.online;
      if (status === "offline") return !item.online;
      if (status === "restricted") return members.some((member) => member.read_only || member.blocked);
      return true;
    });
  }, [entries, room, search, status]);
  const error = query.error ?? groups.error;

  return <>
    <PageHeader
      title="Apparaten"
      description={query.isLoading ? "Inventaris laden…" : <><span className="num">{formatNumber(figures.leds)}</span> leds in totaal{figures.offline ? `, ${figures.offline} offline` : ""}{figures.hidden ? `, ${figures.hidden} verborgen` : ""}{figures.readOnly + figures.blocked ? `, ${figures.readOnly + figures.blocked} beperkt` : ""}</>}
      actions={<Button variant="secondary" onClick={() => rescan.mutate()} busy={rescan.isPending}>Opnieuw scannen</Button>}
    />
    <div className="toolbar">
      <div className="search"><Input aria-label="Apparaten zoeken" data-search placeholder="Zoek op naam, merk, model of ruimte" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="segmented" role="group" aria-label="Statusfilter">{statusFilters.map((item) => <button className={cn(status === item.id && "active")} aria-pressed={status === item.id} key={item.id} onClick={() => setStatus(item.id)}>{item.label}</button>)}</div>
      {roomList.length ? (
        <select className="input lensbar__select" aria-label="Ruimtefilter" value={room} onChange={(event) => setRoom(event.target.value)}>
          <option value="*">Alle ruimtes</option>
          <option value="">Zonder ruimte</option>
          {roomList.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      ) : null}
      {!query.isLoading ? <span className="toolbar__count num">{filtered.length === entries.length ? plural(entries.length, "apparaat", "apparaten") : `${filtered.length} van ${entries.length}`}</span> : null}
    </div>
    {query.isLoading || groups.isLoading ? <LoadingGrid count={6} /> : error ? <ErrorPanel error={error} retry={() => void Promise.all([query.refetch(), groups.refetch()])} /> : !filtered.length ? <EmptyState title="Geen apparaten in deze selectie" description={entries.length ? "Pas de zoekterm of filters aan." : "Er is nog niets gevonden. Voer een scan uit of controleer de device-mapping van de container."} action={entries.length ? <Button variant="secondary" onClick={() => { setSearch(""); setStatus("all"); setRoom("*"); }}>Filters wissen</Button> : <Button onClick={() => rescan.mutate()}>Scannen</Button>} /> : <div className="devices">{filtered.map((entry) => entry.kind === "group" ? <DeviceGroupCard group={entry.group} key={entry.group.id} /> : <DeviceCard device={entry.device} memory={entry.device.device_type === "motherboard" && boards === 1 ? memory : undefined} key={entry.device.id} />)}</div>}
  </>;
}
