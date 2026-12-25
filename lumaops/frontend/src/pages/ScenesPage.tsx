import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { api } from "../api/client";
import type { Page, Scene, SceneApplyResult } from "../api/types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SceneEditor } from "../components/SceneEditor";
import { useToast } from "../components/Toast";
import { TableMini } from "../components/LightTable";
import { SceneNameDialog } from "../components/SceneNameDialog";
import { Button, Card, EmptyState, ErrorPanel, Field, Input, LoadingGrid, Menu, MenuItem, PageHeader } from "../components/ui";
import { formatRelative } from "../lib/format";
import { useInventory, useSystemQuery } from "../lib/inventory";
import { buildTable, sceneColors } from "../lib/table";
import { useI18n } from "../lib/i18n";
import { cn } from "../lib/utils";

interface ScenePreview {
  scene: Scene;
  deviceCount: number;
}

const COLOR_DETAIL_LIMIT = 60;

export function ScenesPage() {
  const { text } = useI18n();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [capture, setCapture] = useState(false);
  const [createEmpty, setCreateEmpty] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteScene, setDeleteScene] = useState<Scene | null>(null);
  const [preview, setPreview] = useState<ScenePreview | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const query = useQuery({ queryKey: ["scenes"], queryFn: () => api<Page<Scene>>("/api/v1/scenes?limit=200") });
  const system = useSystemQuery();
  const { devices } = useInventory();
  const layout = useMemo(() => buildTable(devices), [devices]);
  const scenes = query.data?.items ?? [];
  const details = useQueries({ queries: scenes.slice(0, COLOR_DETAIL_LIMIT).map((scene) => ({ queryKey: ["scene", scene.id], queryFn: () => api<Scene>(`/api/v1/scenes/${scene.id}`), staleTime: 60_000 })) });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["scenes"] });
  const createMutation = useMutation({ mutationFn: (name: string) => api<Scene>("/api/v1/scenes", { method: "POST", body: JSON.stringify({ name, items: [] }) }), onSuccess: (scene) => { notify(text("Lege scène gemaakt.", "Empty scene created.")); setCreateEmpty(false); setEditingId(scene.id); refresh(); }, onError: (error) => notify(error instanceof Error ? error.message : text("Aanmaken mislukt.", "Create failed."), "danger") });
  const duplicate = useMutation({ mutationFn: (id: string) => api<Scene>(`/api/v1/scenes/${id}/duplicate`, { method: "POST", body: JSON.stringify({}) }), onSuccess: () => { notify(text("Scène gedupliceerd.", "Scene duplicated.")); refresh(); }, onError: (error) => notify(error instanceof Error ? error.message : text("Dupliceren mislukt.", "Duplicate failed."), "danger") });
  const importScene = useMutation({ mutationFn: (payload: unknown) => api<Scene>("/api/v1/scenes/import", { method: "POST", body: JSON.stringify(payload) }), onSuccess: () => { notify(text("Scène geïmporteerd.", "Scene imported.")); refresh(); }, onError: (error) => notify(error instanceof Error ? error.message : text("Importeren mislukt.", "Import failed."), "danger") });
  const apply = useMutation({
    mutationFn: (id: string) => api<SceneApplyResult>(`/api/v1/scenes/${id}/apply`, { method: "POST", body: JSON.stringify({ rollback_on_failure: true }) }),
    onSuccess: (result) => {
      const clean = !result.failed.length && !result.skipped.length;
      const summary = clean ? text("Scène gestart.", "Scene started.") : `${result.applied.length} toegepast, ${result.skipped.length} overgeslagen, ${result.failed.length} mislukt${result.rolled_back.length ? `, ${result.rolled_back.length} teruggedraaid` : ""}.`;
      notify(summary, result.status === "succeeded" ? "success" : "danger");
      setPreview(null);
      void queryClient.invalidateQueries();
    },
    onError: (error) => notify(error instanceof Error ? error.message : text("Scène mislukt.", "Scene failed."), "danger"),
  });
  const inspect = useMutation({
    mutationFn: async (scene: Scene) => ({ scene, result: await api<{ device_count: number }>(`/api/v1/scenes/${scene.id}/preview`) }),
    onSuccess: ({ scene, result }) => setPreview({ scene, deviceCount: result.device_count }),
    onError: (error) => notify(error instanceof Error ? error.message : text("Preview mislukt.", "Preview failed."), "danger"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/v1/scenes/${id}`, { method: "DELETE" }),
    onSuccess: () => { notify(text("Scène verwijderd.", "Scene deleted.")); setDeleteScene(null); refresh(); },
    onError: (error) => notify(error instanceof Error ? error.message : text("Verwijderen mislukt.", "Delete failed."), "danger"),
  });
  const submitEmpty = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const name = new FormData(event.currentTarget).get("name"); if (typeof name === "string") createMutation.mutate(name); };
  const onImport = async (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ""; if (!file) return; try { importScene.mutate(JSON.parse(await file.text()) as unknown); } catch { notify(text("Dit bestand bevat geen geldige JSON.", "This file does not contain valid JSON."), "danger"); } };
  const stopped = Boolean(system.data?.emergency_stop);
  const activeId = system.data?.active_scene?.id;

  return <>
    <PageHeader
      title={text("Scènes", "Scenes")}
      description={scenes.length ? text("Klik op een scène om dat licht terug te halen.", "Click a scene to bring its light back.") : undefined}
      actions={<>
        <Menu label={text("Meer", "More")} name={text("Meer manieren om een scène te maken", "More ways to create a scene")}>
          <MenuItem onClick={() => setCreateEmpty(true)}>{text("Lege scène maken", "Create empty scene")}</MenuItem>
          <MenuItem onClick={() => importInput.current?.click()} disabled={importScene.isPending}>{text("Scène importeren", "Import scene")}</MenuItem>
        </Menu>
        {scenes.length ? <Button onClick={() => setCapture(true)}>{text("Bewaar wat nu brandt", "Save the current light")}</Button> : null}
        <input ref={importInput} className="sr-only" tabIndex={-1} type="file" accept="application/json,.json" onChange={(event) => void onImport(event)} aria-label={text("Scènebestand importeren", "Import scene file")} />
      </>}
    />
    {editingId ? <SceneEditor sceneId={editingId} onClose={() => setEditingId(null)} /> : null}
    {createEmpty ? <Card className="sheet"><form onSubmit={submitEmpty}><Field label={text("Naam voor de lege scène", "Empty scene name")}><Input required name="name" autoFocus placeholder={text("Bijvoorbeeld Filmavond", "For example Movie night")} /></Field><div className="form-actions"><Button type="button" variant="ghost" onClick={() => setCreateEmpty(false)}>{text("Annuleren", "Cancel")}</Button><Button type="submit" busy={createMutation.isPending}>{text("Maken", "Create")}</Button></div></form></Card> : null}
    {query.isLoading ? <LoadingGrid /> : query.error ? <ErrorPanel error={query.error} retry={() => void query.refetch()} /> : !scenes.length ? <EmptyState title={text("Nog geen scènes", "No scenes yet")} description={text("Zet het licht zoals je het wilt hebben en bewaar het hier. Daarna haal je het met één klik terug.", "Set the light the way you want it and save it here. One click brings it back.")} action={<Button onClick={() => setCapture(true)}>{text("Bewaar wat nu brandt", "Save the current light")}</Button>} /> : (
      <ul className="scenes">
        {scenes.map((scene, index) => {
          const applying = apply.isPending && apply.variables === scene.id;
          return (
            <li key={scene.id} className={cn("scene", applying && "scene--applying")}>
              <button type="button" className="scene__light" aria-label={text(`${scene.name} starten`, `Run ${scene.name}`)} onClick={() => apply.mutate(scene.id)} disabled={stopped || apply.isPending}><TableMini layout={layout} colors={sceneColors(details[index]?.data, layout, devices)} /></button>
              <div className="scene__text">
                <div>
                  <h2>{scene.name}</h2>
                  <p>{activeId === scene.id ? text("Laatst gestart, ", "Last run, ") : ""}{scene.last_applied_at ? formatRelative(scene.last_applied_at) : text("Nog niet gebruikt", "Not used yet")}</p>
                </div>
                <Menu label={text("Meer", "More")} name={text(`Meer acties voor ${scene.name}`, `More actions for ${scene.name}`)}>
                  <MenuItem onClick={() => inspect.mutate(scene)}>{text("Eerst bekijken", "Preview")}</MenuItem>
                  <MenuItem onClick={() => setEditingId(scene.id)}>{text("Bewerken", "Edit")}</MenuItem>
                  <MenuItem onClick={() => duplicate.mutate(scene.id)}>{text("Dupliceren", "Duplicate")}</MenuItem>
                  <a className="menu__item" href={`/api/v1/scenes/${scene.id}/export`}>{text("Exporteren", "Export")}</a>
                  <MenuItem danger onClick={() => setDeleteScene(scene)}>{text("Verwijderen", "Delete")}</MenuItem>
                </Menu>
              </div>
            </li>
          );
        })}
      </ul>
    )}
    <SceneNameDialog open={capture} onClose={() => setCapture(false)} />
    <ConfirmDialog open={Boolean(deleteScene)} title={text("Scène verwijderen?", "Delete scene?")} description={text(`“${deleteScene?.name ?? ""}” en alle doeltoestanden worden verwijderd.`, `“${deleteScene?.name ?? ""}” and all target states will be deleted.`)} confirmLabel={text("Verwijderen", "Delete")} danger busy={remove.isPending} onClose={() => setDeleteScene(null)} onConfirm={() => deleteScene && remove.mutate(deleteScene.id)} />
    <ConfirmDialog open={Boolean(preview)} title={text("Scènepreview", "Scene preview")} description={text(`“${preview?.scene.name ?? ""}” stuurt opdrachten naar ${preview?.deviceCount ?? 0} unieke apparaten. Bij een vereiste fout worden reeds toegepaste opdrachten teruggedraaid.`, `“${preview?.scene.name ?? ""}” sends commands to ${preview?.deviceCount ?? 0} unique devices. On a required failure, applied commands are rolled back.`)} confirmLabel={text("Nu toepassen", "Apply now")} busy={apply.isPending} confirmDisabled={stopped} onClose={() => setPreview(null)} onConfirm={() => preview && apply.mutate(preview.scene.id)} />
  </>;
}
