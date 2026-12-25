import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Page } from "../api/types";
import { useToast } from "../components/Toast";
import { Button, Card, CardHeader, EmptyState, PageHeader, RouteTabs, StatusTag } from "../components/ui";
import { useI18n } from "../lib/i18n";
import { formatDate } from "../lib/utils";

interface DiscoveryRun { id: string; status: string; found_count: number; inaccessible_count: number; started_at: string; finished_at: string | null }

export function DiscoveryPage() {
  const { text } = useI18n();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const history = useQuery({ queryKey: ["discovery"], queryFn: () => api<Page<DiscoveryRun>>("/api/v1/discovery?limit=50") });
  const discover = useMutation({ mutationFn: () => api<{ found_count: number }>("/api/v1/discovery", { method: "POST" }), onSuccess: (result) => { notify(`${result.found_count} apparaten gesynchroniseerd.`); void queryClient.invalidateQueries({ queryKey: ["discovery"] }); void queryClient.invalidateQueries({ queryKey: ["devices"] }); }, onError: (error) => notify(error instanceof Error ? error.message : "Discovery mislukt.", "danger") });
  return <>
    <PageHeader title={text("Koppelingen", "Integrations")} description={text("Zoeken leest alleen. Er gaat niets naar de hardware.", "Discovery only reads: no implicit writes or aggressive SMBus probes.")} actions={<Button onClick={() => discover.mutate()} busy={discover.isPending}>{text("Discovery starten", "Start discovery")}</Button>} />
    <RouteTabs label="Koppelingen" items={[{ to: "/connectors", label: "Connectoren" }, { to: "/network", label: "Netwerk" }, { to: "/discovery", label: "Discovery" }]} />
    <div className="grid grid--stats"><Card className="discovery-mode"><div><strong>USB & hidraw</strong><p>Via expliciete device mapping</p></div></Card><Card className="discovery-mode"><div><strong>Netwerk</strong><p>Broadcast/multicast indien ingeschakeld</p></div></Card><Card className="discovery-mode"><div><strong>SDK rescan</strong><p>OpenRGB protocol 5</p></div></Card></div>
    <Card><CardHeader title="Scanhistoriek" description="Resultaten en niet-toegankelijke doelen blijven controleerbaar." />{history.data?.items.length ? <div className="table-wrap"><table><thead><tr><th>Gestart</th><th>Status</th><th className="num">Gevonden</th><th className="num">Niet toegankelijk</th><th className="num">Duur</th></tr></thead><tbody>{history.data.items.map((run) => <tr key={run.id}><td>{formatDate(run.started_at)}</td><td><StatusTag status={run.status} /></td><td className="num">{run.found_count}</td><td className="num">{run.inaccessible_count}</td><td className="num">{run.finished_at ? `${Math.max(0, (Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000).toFixed(1).replace(".", ",")} s` : "—"}</td></tr>)}</tbody></table></div> : <EmptyState title="Nog geen scans" description="Start discovery om de lokale OpenRGB-inventory te synchroniseren." />}</Card>
  </>;
}
