import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, type FormEvent } from "react";
import { api } from "../api/client";
import type { Scene } from "../api/types";
import { formatTime } from "../lib/format";
import { describeError } from "../lib/status";
import { useToast } from "./Toast";
import { Button, Field, Input } from "./ui";

/** Keep what burns right now as a scene: one question, its name. */
export function SceneNameDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const capture = useMutation({
    mutationFn: (name: string) => api<Scene>("/api/v1/scenes/capture", { method: "POST", body: JSON.stringify({ name }) }),
    onSuccess: (scene) => { notify(`“${scene.name}” is bewaard.`); void queryClient.invalidateQueries({ queryKey: ["scenes"] }); onClose(); },
    onError: (error) => notify(`Bewaren mislukt. ${describeError(error)}`, "danger"),
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name");
    if (typeof name === "string" && name.trim()) capture.mutate(name.trim());
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="scene-name-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      {open ? (
        <form onSubmit={submit}>
          <h2 id="scene-name-title">Bewaar als scène</h2>
          <p>Alle aangesloten apparaten worden bewaard zoals ze nu branden.</p>
          <Field label="Naam"><Input name="name" required autoFocus maxLength={120} defaultValue={`Licht van ${formatTime(new Date())}`} onFocus={(event) => event.target.select()} /></Field>
          <div className="dialog__actions">
            <Button type="button" variant="ghost" onClick={onClose}>Annuleren</Button>
            <Button type="submit" busy={capture.isPending}>Bewaren</Button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
