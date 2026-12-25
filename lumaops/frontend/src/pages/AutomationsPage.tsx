import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "../api/client";
import type { Automation, AutomationRun, Page, RGBColor, Scene } from "../api/types";
import { AutomationEditor, type AutomationPayload } from "../components/AutomationEditor";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/Toast";
import { DayStrip } from "../components/DayStrip";
import { Leds } from "../components/LightTable";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorPanel, LoadingGrid, Menu, MenuItem, PageHeader, Section, StatusTag } from "../components/ui";
import { formatRelative, plural } from "../lib/format";
import { useInventory } from "../lib/inventory";
import { useNow } from "../lib/live";
import { triggerLabel } from "../lib/status";
import { buildTable, ledColors, sceneColors, type TablePart } from "../lib/table";
import { cn } from "../lib/utils";
import { useI18n } from "../lib/i18n";
import { formatDate } from "../lib/utils";

export function AutomationsPage() {
  const { text } = useI18n();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [editor, setEditor] = useState<Automation | "new" | null>(null);
  const [deleteAutomation, setDeleteAutomation] = useState<Automation | null>(null);
  const [historyAutomation, setHistoryAutomation] = useState<Automation | null>(null);
  const automations = useQuery({ queryKey: ["automations"], queryFn: () => api<Page<Automation>>("/api/v1/automations?limit=200") });
  const scenes = useQuery({ queryKey: ["scenes"], queryFn: () => api<Page<Scene>>("/api/v1/scenes?limit=200") });
  const { devices } = useInventory();
  const layout = useMemo(() => buildTable(devices), [devices]);
  const planned = [...new Set((automations.data?.items ?? []).map(sceneIdOf).filter(Boolean))];
  const details = useQueries({ queries: planned.map((id) => ({ queryKey: ["scene", id], queryFn: () => api<Scene>(`/api/v1/scenes/${id}`), staleTime: 60_000 })) });
  // A strip tells the colour story: one memory module, then the strips (or the small parts when there are none).
  const story = (colorsOf: (part: TablePart) => RGBColor[]): RGBColor[] => {
    const online = (parts: TablePart[]) => parts.filter((part) => part.online);
    const stick = online(layout.sticks).slice(0, 1).flatMap(colorsOf);
    const rest = (online(layout.strips).length ? online(layout.strips) : online(layout.small)).flatMap(colorsOf);
    return [...thin(stick, rest.length ? 12 : 48), ...thin(rest, stick.length ? 36 : 48)];
  };
  const sceneLight = (automation: Automation): RGBColor[] => {
    const scene = details[planned.indexOf(sceneIdOf(automation))]?.data;
    const colors = sceneColors(scene, layout, devices);
    return story((part) => colors.get(part.id) ?? []);
  };
  const current = story((part) => ledColors(devices.find((device) => device.id === part.deviceId)?.state, part.start + part.count).slice(part.start));
  const now = useNow(60_000);
  const history = useQuery({ queryKey: ["automation-runs", historyAutomation?.id], queryFn: () => api<Page<AutomationRun>>(`/api/v1/automations/${historyAutomation?.id}/runs?limit=25`), enabled: Boolean(historyAutomation) });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["automations"] });
  const save = useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: AutomationPayload }) => api<Automation>(`/api/v1/automations${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(payload) }),
    onSuccess: (_, variables) => { notify(variables.id ? text("Planning bijgewerkt.", "Automation updated.") : text("Planning aangemaakt.", "Automation created.")); setEditor(null); refresh(); },
    onError: (error) => notify(error instanceof Error ? error.message : text("Opslaan mislukt.", "Save failed."), "danger"),
  });
  const run = useMutation({
    mutationFn: (id: string) => api<{ status: string }>(`/api/v1/automations/${id}/run`, { method: "POST" }),
    onSuccess: (result) => { notify(result.status === "succeeded" ? text("Planning uitgevoerd.", "Automation executed.") : text(`Uitvoering: ${result.status}`, `Run: ${result.status}`), result.status === "failed" ? "danger" : "success"); refresh(); void queryClient.invalidateQueries({ queryKey: ["automation-runs"] }); },
    onError: (error) => notify(error instanceof Error ? error.message : text("Uitvoering mislukt.", "Run failed."), "danger"),
  });
  const toggle = useMutation({
    mutationFn: (automation: Automation) => api<Automation>(`/api/v1/automations/${automation.id}`, { method: "PUT", body: JSON.stringify(toPayload(automation, !automation.enabled)) }),
    onSuccess: (automation) => { notify(automation.enabled ? text("Planning ingeschakeld.", "Automation enabled.") : text("Planning uitgeschakeld.", "Automation disabled.")); refresh(); },
    onError: (error) => notify(error instanceof Error ? error.message : text("Status wijzigen mislukt.", "Status update failed."), "danger"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/v1/automations/${id}`, { method: "DELETE" }),
    onSuccess: () => { notify(text("Planning verwijderd.", "Automation deleted.")); setDeleteAutomation(null); refresh(); },
    onError: (error) => notify(error instanceof Error ? error.message : text("Verwijderen mislukt.", "Delete failed."), "danger"),
  });
  const error = automations.error ?? scenes.error;

  return <>
    <PageHeader title="Planning" description={automations.data?.total ? <>{plural(automations.data.items.filter((item) => item.enabled).length, "actieve regel", "actieve regels")} van {automations.data.total}</> : text("Laat een scène vanzelf starten op een vast tijdstip.", "Schedule scenes by weekday.")} actions={<Button variant={automations.data?.items.length ? "primary" : "secondary"} onClick={() => setEditor("new")}>{text("Scène plannen", "New automation")}</Button>} />
    {layout.parts.length && automations.data?.items.length ? <DayStrip automations={automations.data.items} current={current} sceneLight={sceneLight} now={now} /> : null}
    {editor ? <AutomationEditor key={editor === "new" ? "new" : editor.id} automation={editor === "new" ? undefined : editor} scenes={scenes.data} busy={save.isPending} onClose={() => setEditor(null)} onSubmit={(payload) => save.mutate({ id: editor === "new" ? undefined : editor.id, payload })} /> : null}
    {historyAutomation ? <Card className="sheet"><CardHeader title={text(`Historiek van ${historyAutomation.name}`, `Run history of ${historyAutomation.name}`)} description={text("De 25 meest recente handmatige en geplande uitvoeringen.", "The 25 most recent manual and scheduled runs.")} action={<Button variant="ghost" onClick={() => setHistoryAutomation(null)}>{text("Sluiten", "Close")}</Button>} />{history.isLoading ? <LoadingGrid count={2} /> : history.error ? <ErrorPanel error={history.error} retry={() => void history.refetch()} /> : !history.data?.items.length ? <EmptyState title={text("Nog geen uitvoeringen", "No runs yet")} description={text("Test de regel om de eerste uitvoering vast te leggen.", "Test the automation to record its first run.")} /> : <div className="run-list">{history.data.items.map((item) => <div className="run-row" key={item.id}><StatusTag status={item.status} /><span className="num">{formatDate(item.started_at)}</span><span>{triggerLabel(item.trigger.type)}</span><span className="run-row__error">{item.error || "—"}</span></div>)}</div>}</Card> : null}
    {error ? <ErrorPanel error={error} retry={() => void Promise.all([automations.refetch(), scenes.refetch()])} /> : automations.isLoading ? <LoadingGrid /> : !automations.data?.items.length ? <EmptyState title={text("Nog niets gepland", "No automations yet")} description={text("Kies een scène, een tijdstip en de dagen. LumaOps start het licht dan vanzelf.", "Schedule a scene at a time on selected weekdays.")} action={<Button onClick={() => setEditor("new")}>{text("Scène plannen", "Create first automation")}</Button>} /> : <Section title="Regels" ><div className="automation-list">{[...automations.data.items].sort((a, b) => startTime(a).localeCompare(startTime(b))).map((automation) => <div key={automation.id} className={cn("automation-row", !automation.enabled && "automation-row--off")}><span className="automation-row__time num">{typeof automation.trigger.at === "string" ? automation.trigger.at : "—"}</span><span className="automation-row__light"><Leds colors={sceneLight(automation)} haze={false} /></span><div className="automation-row__main"><div><h2>{automation.name}</h2><p>{[scenes.data?.items.find((scene) => scene.id === sceneIdOf(automation))?.name ?? text("onbekende scène", "unknown scene"), weekdaySummary(automation.trigger.weekdays, text)].join(", ")}</p></div><div className="automation-row__meta"><span>{!automation.enabled ? text("Uitgeschakeld", "Disabled") : automation.next_run_at ? `${text("Start", "Starts")} ${formatRelative(automation.next_run_at, now)}` : null}</span>{automation.last_run_at ? <span>{text("Vorige keer", "Last")} {formatRelative(automation.last_run_at, now)}</span> : null}{automation.last_error ? <Badge tone="danger">{automation.last_error}</Badge> : null}</div></div><div className="automation-row__actions"><Button variant="secondary" onClick={() => run.mutate(automation.id)} busy={run.isPending && run.variables === automation.id}>{text("Test", "Test")}</Button><Menu label={text("Meer", "More")} name={text(`Meer acties voor ${automation.name}`, `More actions for ${automation.name}`)}><MenuItem title={automation.enabled ? text("Uitschakelen", "Disable") : text("Inschakelen", "Enable")} onClick={() => toggle.mutate(automation)}>{automation.enabled ? text("Uitschakelen", "Disable") : text("Inschakelen", "Enable")}</MenuItem><MenuItem title={text("Historiek", "History")} onClick={() => setHistoryAutomation(automation)}>{text("Historiek", "History")}</MenuItem><MenuItem onClick={() => setEditor(automation)}>{text("Bewerken", "Edit")}</MenuItem><MenuItem danger onClick={() => setDeleteAutomation(automation)}>{text("Verwijderen", "Delete")}</MenuItem></Menu></div></div>)}</div></Section>}
    <ConfirmDialog open={Boolean(deleteAutomation)} title={text("Planning verwijderen?", "Delete automation?")} description={text(`“${deleteAutomation?.name ?? ""}” wordt uitgeschakeld en verwijderd. Bestaande uitvoeringshistoriek blijft bewaard.`, `“${deleteAutomation?.name ?? ""}” will be disabled and deleted. Existing run history is preserved.`)} confirmLabel={text("Verwijderen", "Delete")} danger busy={remove.isPending} onClose={() => setDeleteAutomation(null)} onConfirm={() => deleteAutomation && remove.mutate(deleteAutomation.id)} />
  </>;
}

const startTime = (automation: Automation): string => (typeof automation.trigger.at === "string" ? automation.trigger.at : "");
const sceneIdOf = (automation: Automation): string => (typeof automation.actions[0]?.scene_id === "string" ? automation.actions[0].scene_id : "");
const thin = (colors: RGBColor[], size: number): RGBColor[] => (colors.length <= size ? colors : Array.from({ length: size }, (_, index) => colors[Math.floor((index * colors.length) / size)]!));

function toPayload(automation: Automation, enabled: boolean): AutomationPayload {
  const sceneId = automation.actions[0]?.scene_id;
  return {
    name: automation.name,
    description: automation.description,
    enabled,
    trigger: {
      type: "time",
      at: typeof automation.trigger.at === "string" ? automation.trigger.at : "20:00",
      weekdays: Array.isArray(automation.trigger.weekdays) ? automation.trigger.weekdays.map(Number) : [0, 1, 2, 3, 4, 5, 6],
    },
    actions: [{ type: "scene", scene_id: typeof sceneId === "string" ? sceneId : "" }],
    timezone: automation.timezone,
    cooldown_seconds: automation.cooldown_seconds,
    conflict_key: automation.conflict_key,
  };
}

function weekdaySummary(value: unknown, text: (dutch: string, english: string) => string): string {
  if (!Array.isArray(value) || value.length === 7) return text("elke dag", "every day");
  const labels = text("ma,di,wo,do,vr,za,zo", "Mon,Tue,Wed,Thu,Fri,Sat,Sun").split(",");
  return value.map(Number).map((day) => labels[day]).filter(Boolean).join(", ");
}
