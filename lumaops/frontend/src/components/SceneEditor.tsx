import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { Device, DeviceState, Group, Page, Scene, SceneItem } from "../api/types";
import { useI18n } from "../lib/i18n";
import { formValue, hexToColor } from "../lib/utils";
import { useToast } from "./Toast";
import { Button, Card, CardHeader, ErrorPanel, Field, Input, LoadingGrid, Select } from "./ui";

interface SceneEditorProps {
  sceneId: string;
  onClose: () => void;
}

type EditableItem = Omit<SceneItem, "id"> & { id?: string };

export function SceneEditor({ sceneId, onClose }: SceneEditorProps) {
  const { text } = useI18n();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const scene = useQuery({ queryKey: ["scene", sceneId], queryFn: () => api<Scene>(`/api/v1/scenes/${sceneId}`) });
  const devices = useQuery({ queryKey: ["devices"], queryFn: () => api<Page<Device>>("/api/v1/devices?limit=500") });
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => api<Group[]>("/api/v1/groups") });
  const [items, setItems] = useState<EditableItem[]>([]);

  useEffect(() => {
    if (scene.data?.items) setItems(scene.data.items);
  }, [scene.data]);

  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api<Scene>(`/api/v1/scenes/${sceneId}`, { method: "PUT", body: JSON.stringify(payload) }),
    onSuccess: () => {
      notify(text("Scène opgeslagen.", "Scene saved."));
      void queryClient.invalidateQueries({ queryKey: ["scenes"] });
      void queryClient.invalidateQueries({ queryKey: ["scene", sceneId] });
      onClose();
    },
    onError: (error) => notify(error instanceof Error ? error.message : text("Opslaan mislukt.", "Save failed."), "danger"),
  });

  if (scene.isLoading || devices.isLoading || groups.isLoading) return <LoadingGrid count={2} />;
  if (scene.error || devices.error || groups.error || !scene.data) {
    return <ErrorPanel error={scene.error ?? devices.error ?? groups.error} retry={() => void Promise.all([scene.refetch(), devices.refetch(), groups.refetch()])} />;
  }

  const targetName = (item: EditableItem) => {
    if (item.target_type === "device") {
      const device = devices.data?.items.find((candidate) => candidate.id === item.target_id);
      return device?.alias || device?.name || item.target_id;
    }
    return groups.data?.find((candidate) => candidate.id === item.target_id)?.name || item.target_id;
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save.mutate({
      name: data.get("name"),
      description: data.get("description") || null,
      favorite: data.get("favorite") === "on",
      items: items.map((item, index) => ({ ...item, sort_order: index })),
    });
  };
  const addItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const target = formValue(data, "target");
    if (!target.includes(":")) return;
    const [targetType, targetId] = target.split(":", 2) as ["device" | "group", string];
    const state: DeviceState = {};
    const power = data.get("power");
    if (power === "unchanged" && data.get("include_color") !== "on" && data.get("include_brightness") !== "on") {
      notify(text("Selecteer minstens één eigenschap voor dit doel.", "Select at least one property for this target."), "danger");
      return;
    }
    if (power === "on") state.power = true;
    if (power === "off") state.power = false;
    if (data.get("include_color") === "on") state.colors = [hexToColor(formValue(data, "color"))];
    if (data.get("include_brightness") === "on") state.brightness = Number(data.get("brightness"));
    setItems((current) => [
      ...current.filter((item) => !(item.target_type === targetType && item.target_id === targetId)),
      { target_type: targetType, target_id: targetId, state, required: true, sort_order: current.length },
    ]);
    event.currentTarget.reset();
  };

  return (
    <Card className="resource-editor">
      <CardHeader
        title={text("Scène bewerken", "Edit scene")}
        description={text("Stel doelen en alleen de gewenste eigenschappen in. Niet aangevinkte eigenschappen blijven ongemoeid.", "Configure targets and only the desired properties. Unchecked properties remain unchanged.")}
        action={<Button type="button" variant="ghost" onClick={onClose}><X size={16} /> {text("Sluiten", "Close")}</Button>}
      />
      <form id="scene-metadata" className="form-stack" onSubmit={submit}>
        <div className="form-grid form-grid--two">
          <Field label={text("Naam", "Name")}><Input name="name" required defaultValue={scene.data.name} /></Field>
          <Field label={text("Omschrijving", "Description")}><Input name="description" defaultValue={scene.data.description ?? ""} /></Field>
        </div>
        <label className="checkbox-row"><input name="favorite" type="checkbox" defaultChecked={scene.data.favorite} /> {text("Toon als favoriete scène", "Show as favorite scene")}</label>
      </form>
      <div className="resource-editor__section">
        <h3>{text("Doeltoestanden", "Target states")}</h3>
        {!items.length ? <p className="muted">{text("Deze scène bevat nog geen doelen.", "This scene has no targets yet.")}</p> : (
          <div className="scene-item-list">
            {items.map((item) => (
              <div className="scene-item" key={`${item.target_type}:${item.target_id}`}>
                <div><strong>{targetName(item)}</strong><span>{item.target_type === "group" ? text("Groep", "Group") : text("Apparaat", "Device")} · {describeState(item.state, text)}</span></div>
                <Button type="button" variant="ghost" title={text("Verwijderen", "Remove")} aria-label={text(`Doel ${targetName(item)} verwijderen`, `Remove target ${targetName(item)}`)} onClick={() => setItems((current) => current.filter((candidate) => candidate !== item))}><Trash2 size={16} /></Button>
              </div>
            ))}
          </div>
        )}
      </div>
      <form className="scene-target-form" onSubmit={addItem}>
        <Field label={text("Doel", "Target")}>
          <Select name="target" required defaultValue="">
            <option value="" disabled>{text("Selecteer apparaat of groep", "Select device or group")}</option>
            <optgroup label={text("Apparaten", "Devices")}>{devices.data?.items.map((device) => <option key={device.id} value={`device:${device.id}`}>{device.alias || device.name}</option>)}</optgroup>
            <optgroup label={text("Groepen", "Groups")}>{groups.data?.map((group) => <option key={group.id} value={`group:${group.id}`}>{group.name}</option>)}</optgroup>
          </Select>
        </Field>
        <Field label={text("Voeding", "Power")}><Select name="power" defaultValue="unchanged"><option value="unchanged">{text("Niet wijzigen", "Unchanged")}</option><option value="on">{text("Aan", "On")}</option><option value="off">{text("Uit", "Off")}</option></Select></Field>
        <Field label={text("Kleur", "Color")}><div className="option-control"><input name="include_color" type="checkbox" aria-label={text("Kleur opnemen", "Include color")} /><input name="color" type="color" defaultValue="#5660ff" /></div></Field>
        <Field label={text("Helderheid", "Brightness")}><div className="option-control"><input name="include_brightness" type="checkbox" aria-label={text("Helderheid opnemen", "Include brightness")} /><Input name="brightness" type="number" min="0" max="100" defaultValue="100" /></div></Field>
        <Button type="submit" variant="secondary"><Plus size={16} /> {text("Doel toevoegen", "Add target")}</Button>
      </form>
      <div className="resource-editor__actions"><Button type="button" variant="ghost" onClick={onClose}>{text("Annuleren", "Cancel")}</Button><Button type="submit" form="scene-metadata" busy={save.isPending}><Save size={16} /> {text("Scène opslaan", "Save scene")}</Button></div>
    </Card>
  );
}

function describeState(state: DeviceState, text: (dutch: string, english: string) => string): string {
  const values: string[] = [];
  if (state.power !== undefined && state.power !== null) values.push(state.power ? text("aan", "on") : text("uit", "off"));
  const color = state.colors?.[0];
  if (color) values.push(`rgb(${color.red}, ${color.green}, ${color.blue})`);
  if (state.brightness !== undefined && state.brightness !== null) values.push(`${state.brightness}%`);
  return values.join(" · ") || text("geen eigenschappen", "no properties");
}
