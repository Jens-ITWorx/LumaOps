import { Save, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Automation, Page, Scene } from "../api/types";
import { useI18n } from "../lib/i18n";
import { formValue } from "../lib/utils";
import { Button, Card, CardHeader, Field, Input, Select } from "./ui";

export interface AutomationPayload {
  name: string;
  description: string | null;
  enabled: boolean;
  trigger: { type: "time"; at: string; weekdays: number[] };
  actions: Array<{ type: "scene"; scene_id: string }>;
  timezone: string;
  cooldown_seconds: number;
  conflict_key: string | null;
}

interface AutomationEditorProps {
  automation?: Automation;
  scenes?: Page<Scene>;
  busy: boolean;
  onSubmit: (payload: AutomationPayload) => void;
  onClose: () => void;
}

const weekdays = [
  [0, "Ma", "Mon"],
  [1, "Di", "Tue"],
  [2, "Wo", "Wed"],
  [3, "Do", "Thu"],
  [4, "Vr", "Fri"],
  [5, "Za", "Sat"],
  [6, "Zo", "Sun"],
] as const;

export function AutomationEditor({ automation, scenes, busy, onSubmit, onClose }: AutomationEditorProps) {
  const { text } = useI18n();
  const selectedWeekdays = Array.isArray(automation?.trigger.weekdays) ? automation.trigger.weekdays.map(Number) : [0, 1, 2, 3, 4, 5, 6];
  const [selectedDays, setSelectedDays] = useState(selectedWeekdays);
  const sceneId = typeof automation?.actions[0]?.scene_id === "string" ? automation.actions[0].scene_id : "";
  const at = typeof automation?.trigger.at === "string" ? automation.trigger.at : "20:00";
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSubmit({
      name: formValue(data, "name").trim(),
      description: formValue(data, "description").trim() || null,
      enabled: data.get("enabled") === "on",
      trigger: { type: "time", at: formValue(data, "at"), weekdays: selectedDays },
      actions: [{ type: "scene", scene_id: formValue(data, "scene") }],
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      cooldown_seconds: Number(data.get("cooldown")),
      conflict_key: formValue(data, "conflict_key").trim() || null,
    });
  };

  return (
    <Card className="resource-editor">
      <CardHeader title={automation ? text("Automation bewerken", "Edit automation") : text("Automation aanmaken", "Create automation")} description={text("Plan een scène op geselecteerde weekdagen en voorkom conflicterende uitvoeringen.", "Schedule a scene on selected weekdays and prevent conflicting runs.")} action={<Button type="button" variant="ghost" onClick={onClose}><X size={16} /> {text("Sluiten", "Close")}</Button>} />
      <form onSubmit={submit} className="form-stack">
        <div className="form-grid form-grid--two"><Field label={text("Naam", "Name")}><Input name="name" required autoFocus defaultValue={automation?.name ?? ""} placeholder={text("Avondverlichting", "Evening lights")} /></Field><Field label={text("Omschrijving", "Description")}><Input name="description" defaultValue={automation?.description ?? ""} /></Field></div>
        <div className="form-grid form-grid--three"><Field label={text("Tijdstip", "Time")}><Input name="at" type="time" required defaultValue={at} /></Field><Field label={text("Scène", "Scene")}><Select name="scene" required defaultValue={sceneId}><option value="">{text("Selecteer een scène", "Select a scene")}</option>{scenes?.items.map((scene) => <option key={scene.id} value={scene.id}>{scene.name}</option>)}</Select></Field><Field label={text("Cooldown (seconden)", "Cooldown (seconds)")}><Input name="cooldown" type="number" min="0" max="604800" defaultValue={automation?.cooldown_seconds ?? 60} /></Field></div>
        <fieldset className="weekday-grid"><legend>{text("Weekdagen", "Weekdays")}</legend>{weekdays.map(([value, dutch, english]) => <label key={value}><input type="checkbox" name="weekdays" value={value} checked={selectedDays.includes(value)} onChange={(event) => setSelectedDays((current) => event.target.checked ? [...current, value].sort() : current.filter((day) => day !== value))} /> <span>{text(dutch, english)}</span></label>)}</fieldset>
        {!selectedDays.length ? <p className="field-error" role="alert">{text("Selecteer minstens één weekdag.", "Select at least one weekday.")}</p> : null}
        <Field label={text("Conflictgroep (optioneel)", "Conflict group (optional)")} hint={text("Regels met dezelfde sleutel worden nooit gelijktijdig uitgevoerd.", "Rules with the same key never run concurrently.")}><Input name="conflict_key" defaultValue={automation?.conflict_key ?? ""} placeholder="woonkamer" /></Field>
        <label className="checkbox-row"><input name="enabled" type="checkbox" defaultChecked={automation?.enabled ?? true} /> {text("Automation is actief", "Automation is enabled")}</label>
        <div className="form-actions"><Button variant="ghost" type="button" onClick={onClose}>{text("Annuleren", "Cancel")}</Button><Button type="submit" busy={busy} disabled={!selectedDays.length}><Save size={16} /> {automation ? text("Wijzigingen opslaan", "Save changes") : text("Aanmaken", "Create")}</Button></div>
      </form>
    </Card>
  );
}
