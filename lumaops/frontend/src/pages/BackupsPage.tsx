import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/Toast";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorPanel, LoadingGrid, PageHeader } from "../components/ui";
import { formatBytes, formatDateTime } from "../lib/format";
import { useI18n } from "../lib/i18n";

interface Backup { name: string; size: number; modified_at: number }

export function BackupsPage() {
  const { text } = useI18n();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [restore, setRestore] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["backups"], queryFn: () => api<Backup[]>("/api/v1/backups") });
  const create = useMutation({ mutationFn: () => api<Backup>("/api/v1/backups", { method: "POST" }), onSuccess: () => { notify("Databaseback-up aangemaakt."); void queryClient.invalidateQueries({ queryKey: ["backups"] }); }, onError: (error) => notify(error instanceof Error ? error.message : "Back-up mislukt.", "danger") });
  const restoreMutation = useMutation({ mutationFn: (name: string) => api<{ safety_backup: string }>("/api/v1/backups/restore", { method: "POST", body: JSON.stringify({ name }) }), onSuccess: (result) => { notify(`Hersteld. Veiligheidskopie: ${result.safety_backup}`); setRestore(null); void queryClient.invalidateQueries(); }, onError: (error) => notify(error instanceof Error ? error.message : "Herstel mislukt.", "danger") });
  return <>
    <PageHeader title={text("Back-up & herstel", "Backup & restore")} description={text("Bewaar je scènes, planning en instellingen, en zet ze later terug.", "SQLite backups are atomic; also store /config/openrgb and secret.key outside the server.")} actions={<Button onClick={() => create.mutate()} busy={create.isPending}>{text("Nieuwe back-up", "New backup")}</Button>} />
    <div className="alert alert--info"><div><strong>Een volledige back-up bestaat uit drie delen</strong><p>Database, /config/openrgb en /config/lumaops/secret.key. Zonder de sleutel zijn connectorsecrets niet herstelbaar.</p></div></div>
    <Card><CardHeader title="Bewaarde back-ups" description="Voor elk herstel maakt LumaOps vanzelf een extra veiligheidskopie." />{query.isLoading ? <LoadingGrid count={2} /> : query.error ? <ErrorPanel error={query.error} retry={() => void query.refetch()} /> : query.data?.length ? <div className="backup-list">{query.data.map((backup) => <div className="backup-row" key={backup.name}><div><strong>{backup.name}</strong><p><span className="num">{formatBytes(backup.size)} · {formatDateTime(backup.modified_at * 1000)}</span></p></div><Badge>SQLite</Badge><Button variant="secondary" onClick={() => setRestore(backup.name)}>Herstellen</Button></div>)}</div> : <EmptyState title="Nog geen back-ups" description="Maak een eerste herstelpunt voordat je hardware en scènes configureert." />}</Card>
    <ConfirmDialog open={restore !== null} title="Database herstellen?" description={`Alle huidige LumaOps-data wordt vervangen door ${restore ?? "deze back-up"}. Eerst wordt automatisch een veiligheidskopie gemaakt.`} confirmLabel="Herstellen" danger onClose={() => setRestore(null)} onConfirm={() => restore && restoreMutation.mutate(restore)} />
  </>;
}
