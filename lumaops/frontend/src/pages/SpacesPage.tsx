import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { Group, Room } from "../api/types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Leds } from "../components/LightTable";
import { useToast } from "../components/Toast";
import { Button, Card, CardHeader, EmptyState, ErrorPanel, Field, Input, LoadingGrid, Menu, MenuItem, PageHeader, Section } from "../components/ui";
import { plural } from "../lib/format";
import { deviceLabel, useInventory, useVisibleDevicesQuery } from "../lib/inventory";
import { ledColors } from "../lib/table";
import { useI18n } from "../lib/i18n";
import { formValue, hexToColor } from "../lib/utils";

type Editor = { kind: "room"; item?: Room } | { kind: "group"; item?: Group };
type DeleteTarget = { kind: "room" | "group"; id: string; name: string };

export function SpacesPage() {
  const { text } = useI18n();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [controlGroup, setControlGroup] = useState<Group | null>(null);
  const [groupColor, setGroupColor] = useState("#ffb45e");
  const [groupBrightness, setGroupBrightness] = useState(100);

  const rooms = useQuery({ queryKey: ["rooms"], queryFn: () => api<Room[]>("/api/v1/rooms") });
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => api<Group[]>("/api/v1/groups") });
  const devices = useVisibleDevicesQuery();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["rooms"] });
    void queryClient.invalidateQueries({ queryKey: ["groups"] });
    void queryClient.invalidateQueries({ queryKey: ["devices"] });
  };
  const save = useMutation({
    mutationFn: ({ kind, id, payload }: { kind: "room" | "group"; id?: string; payload: Record<string, unknown> }) => api(
      `/api/v1/${kind === "room" ? "rooms" : "groups"}${id ? `/${id}` : ""}`,
      { method: id ? "PUT" : "POST", body: JSON.stringify(payload) },
    ),
    onSuccess: (_, variables) => {
      notify(variables.id ? text("Indeling bijgewerkt.", "Organization updated.") : text("Indeling aangemaakt.", "Organization created."));
      setEditor(null);
      invalidate();
    },
    onError: (error) => notify(error instanceof Error ? error.message : text("Opslaan mislukt.", "Save failed."), "danger"),
  });
  const remove = useMutation({
    mutationFn: (target: DeleteTarget) => api(`/api/v1/${target.kind === "room" ? "rooms" : "groups"}/${target.id}`, { method: "DELETE" }),
    onSuccess: () => {
      notify(text("Indeling verwijderd.", "Organization removed."));
      setDeleteTarget(null);
      invalidate();
    },
    onError: (error) => notify(error instanceof Error ? error.message : text("Verwijderen mislukt.", "Delete failed."), "danger"),
  });
  const loadGroup = useMutation({
    mutationFn: (id: string) => api<Group>(`/api/v1/groups/${id}`),
    onSuccess: (item) => setEditor({ kind: "group", item }),
    onError: (error) => notify(error instanceof Error ? error.message : text("Groep laden mislukt.", "Failed to load group."), "danger"),
  });
  const groupState = useMutation({
    mutationFn: ({ id, state }: { id: string; state: Record<string, unknown> }) => api<{ results: Array<{ status: string }> }>(`/api/v1/groups/${id}/state`, { method: "POST", body: JSON.stringify({ state }) }),
    onSuccess: (result) => {
      const failed = result.results.filter((item) => item.status === "failed").length;
      notify(failed ? text(`${failed} apparaten konden niet worden bijgewerkt.`, `${failed} devices could not be updated.`) : text("Groep bijgewerkt.", "Group updated."), failed ? "danger" : "success");
      setControlGroup(null);
      void queryClient.invalidateQueries({ queryKey: ["devices"] });
      void queryClient.invalidateQueries({ queryKey: ["system"] });
    },
    onError: (error) => notify(error instanceof Error ? error.message : text("Groepsopdracht mislukt.", "Group command failed."), "danger"),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor) return;
    const data = new FormData(event.currentTarget);
    const name = formValue(data, "name").trim();
    const description = formValue(data, "description").trim() || null;
    if (!name) return;
    if (editor.kind === "room") {
      save.mutate({ kind: "room", id: editor.item?.id, payload: { name, description, sort_order: editor.item?.sort_order ?? 0 } });
      return;
    }
    const tags = formValue(data, "tags").split(",").map((tag) => tag.trim()).filter(Boolean);
    save.mutate({
      kind: "group",
      id: editor.item?.id,
      payload: {
        name,
        description,
        sort_order: editor.item?.sort_order ?? 0,
        device_ids: data.getAll("devices").map(String),
        dynamic_query: tags.length ? { tags, match: data.get("tag_match") === "any" ? "any" : "all" } : null,
      },
    });
  };
  const error = rooms.error ?? groups.error ?? devices.error;
  const { devices: inventory } = useInventory();
  const roomMembers = (roomId: string) => inventory.filter((device) => device.room_id === roomId && !device.hidden);

  return <>
    <PageHeader
      title={text("Ruimtes", "Spaces")}
      actions={<><Button variant="secondary" onClick={() => setEditor({ kind: "room" })}>{text("Nieuwe kamer", "New room")}</Button><Button onClick={() => setEditor({ kind: "group" })}>{text("Nieuwe groep", "New group")}</Button></>}
    />
    {editor ? (
      <Card className="sheet">
        <CardHeader title={editor.item ? text("Indeling bewerken", "Edit organization") : editor.kind === "room" ? text("Kamer aanmaken", "Create room") : text("Groep aanmaken", "Create group")} description={editor.kind === "room" ? text("Gebruik een herkenbare fysieke locatie.", "Use a recognizable physical location.") : text("Selecteer apparaten en/of match dynamisch op tags.", "Select devices and/or match dynamically by tags.")} />
        <form onSubmit={submit}>
          <div className="form-grid form-grid--two"><Field label={text("Naam", "Name")}><Input name="name" required autoFocus defaultValue={editor.item?.name ?? ""} placeholder={editor.kind === "room" ? text("Bijvoorbeeld Werkplek", "For example Workspace") : text("Bijvoorbeeld Bureauverlichting", "For example Desk lights")} /></Field><Field label={text("Omschrijving", "Description")}><Input name="description" defaultValue={editor.item?.description ?? ""} /></Field></div>
          {editor.kind === "group" ? <>
            <div className="form-grid form-grid--two"><Field label={text("Dynamische tags (optioneel)", "Dynamic tags (optional)")}><Input name="tags" defaultValue={editor.item?.dynamic_query?.tags?.join(", ") ?? ""} placeholder="bureau, rgb" /></Field><Field label={text("Tagmatching", "Tag matching")}><select className="input" name="tag_match" defaultValue={editor.item?.dynamic_query?.match ?? "all"}><option value="all">{text("Alle tags", "All tags")}</option><option value="any">{text("Minstens één tag", "At least one tag")}</option></select></Field></div>
            <fieldset className="check-grid"><legend>{text("Statische apparaten", "Static devices")}</legend>{devices.data?.items.map((device) => <label key={device.id}><input type="checkbox" name="devices" value={device.id} defaultChecked={editor.item?.devices?.some((item) => item.id === device.id)} /> <span>{device.alias || device.name}</span></label>)}</fieldset>
          </> : null}
          <div className="form-actions"><Button variant="ghost" type="button" onClick={() => setEditor(null)}>{text("Annuleren", "Cancel")}</Button><Button type="submit" busy={save.isPending}>{editor.item ? text("Opslaan", "Save") : text("Aanmaken", "Create")}</Button></div>
        </form>
      </Card>
    ) : null}
    {error ? <ErrorPanel error={error} retry={() => void Promise.all([rooms.refetch(), groups.refetch(), devices.refetch()])} /> : null}
    <Section title={text("Kamers", "Rooms")} meta={rooms.data?.length ? plural(rooms.data.length, "kamer", "kamers") : undefined}>
      {rooms.isLoading ? <LoadingGrid /> : rooms.data?.length ? <div className="space-list">{rooms.data.map((room) => { const members = roomMembers(room.id); return <div key={room.id} className="space-row"><div className="space-row__name"><strong className="truncate">{room.name}</strong><span className="truncate">{room.description || plural(room.device_count, "apparaat", "apparaten")}</span></div><div className="space-row__members">{members.length ? <Leds colors={members.flatMap((device) => ledColors(device.online ? device.state : undefined, Math.min(device.led_count, 40)))} haze={false} /> : null}<span className="truncate">{members.length ? members.map(deviceLabel).join(", ") : "Nog geen apparaten toegewezen"}</span></div><div className="row-actions"><Menu label={text("Meer", "More")} name={text(`Meer acties voor ${room.name}`, `More actions for ${room.name}`)}><MenuItem onClick={() => setEditor({ kind: "room", item: room })}>{text("Bewerken", "Edit")}</MenuItem><MenuItem danger onClick={() => setDeleteTarget({ kind: "room", id: room.id, name: room.name })}>{text("Verwijderen", "Delete")}</MenuItem></Menu></div></div>; })}</div> : <EmptyState title={text("Nog geen kamers", "No rooms yet")} description={text("Maak je eerste fysieke locatie aan.", "Create your first physical location.")} />}
    </Section>
    <Section title={text("Groepen", "Logical groups")} meta={groups.data?.length ? plural(groups.data.length, "groep", "groepen") : undefined}>
      {groups.isLoading ? <LoadingGrid /> : groups.data?.length ? <div className="space-list">{groups.data.map((group) => <div key={group.id} className="space-row"><div className="space-row__name"><strong className="truncate">{group.name}</strong><span className="truncate">{group.description || (group.dynamic_query ? text("volgt tags", "dynamic by tags") : text("vaste selectie", "static selection"))}</span></div><div className="space-row__members"><span className="num">{plural(group.device_count, "apparaat", "apparaten")}</span>{group.dynamic_query?.tags?.length ? <span className="truncate mono">{group.dynamic_query.match === "any" ? "één van" : "alle"}: {group.dynamic_query.tags.join(", ")}</span> : null}</div><div className="row-actions"><Button variant="secondary" onClick={() => setControlGroup(group)}>{text("Licht instellen", "Set light")}</Button><Menu label={text("Meer", "More")} name={text(`Meer acties voor ${group.name}`, `More actions for ${group.name}`)}><MenuItem onClick={() => groupState.mutate({ id: group.id, state: { power: false } })}>{text("Uitschakelen", "Turn off")}</MenuItem><MenuItem onClick={() => loadGroup.mutate(group.id)}>{text("Bewerken", "Edit")}</MenuItem><MenuItem danger onClick={() => setDeleteTarget({ kind: "group", id: group.id, name: group.name })}>{text("Verwijderen", "Delete")}</MenuItem></Menu></div></div>)}</div> : <EmptyState title={text("Nog geen groepen", "No groups yet")} description={text("Maak een groep om meerdere apparaten tegelijk te bedienen.", "Create a group to control multiple devices together.")} />}
    </Section>
    <ConfirmDialog open={Boolean(deleteTarget)} title={text("Indeling verwijderen?", "Delete organization?")} description={text(`“${deleteTarget?.name ?? ""}” wordt verwijderd. Apparaten zelf blijven behouden.`, `“${deleteTarget?.name ?? ""}” will be deleted. Devices themselves are preserved.`)} confirmLabel={text("Verwijderen", "Delete")} danger busy={remove.isPending} onClose={() => setDeleteTarget(null)} onConfirm={() => deleteTarget && remove.mutate(deleteTarget)} />
    <ConfirmDialog open={Boolean(controlGroup)} title={text("Groep bedienen", "Control group")} description={text(`Pas kleur en helderheid toe op alle geschikte apparaten in “${controlGroup?.name ?? ""}”.`, `Apply color and brightness to all capable devices in “${controlGroup?.name ?? ""}”.`)} confirmLabel={text("Toepassen", "Apply")} busy={groupState.isPending} confirmDisabled={!/^#[0-9a-f]{6}$/i.test(groupColor)} onClose={() => setControlGroup(null)} onConfirm={() => controlGroup && groupState.mutate({ id: controlGroup.id, state: { power: true, colors: [hexToColor(groupColor)], brightness: groupBrightness } })}>
      <div className="dialog-form"><Field label={text("Kleur", "Color")}><div className="large-color"><input type="color" value={groupColor} onChange={(event) => setGroupColor(event.target.value)} /><Input value={groupColor.toUpperCase()} onChange={(event) => setGroupColor(event.target.value)} /></div></Field><Field label={text(`Helderheid ${groupBrightness}%`, `Brightness ${groupBrightness}%`)}><input className="range" type="range" min="0" max="100" value={groupBrightness} onChange={(event) => setGroupBrightness(Number(event.target.value))} /></Field></div>
    </ConfirmDialog>
  </>;
}
