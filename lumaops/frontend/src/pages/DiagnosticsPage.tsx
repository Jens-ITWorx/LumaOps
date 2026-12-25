import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { ComponentHealth, HealthStatus } from "../api/types";
import { useToast } from "../components/Toast";
import { Badge, Card, CardHeader, ErrorPanel, LoadingGrid, PageHeader, StatusBadge } from "../components/ui";
import { useI18n } from "../lib/i18n";

interface Health { status: HealthStatus; components: Record<string, ComponentHealth>; checked_at: string }

export function DiagnosticsPage() {
  const { text } = useI18n();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<Health>("/api/v1/health"), refetchInterval: 15_000 });
  const clearStop = useMutation({ mutationFn: () => api("/api/v1/commands/emergency-stop", { method: "DELETE" }), onSuccess: () => { notify("Noodstop vrijgegeven."); void queryClient.invalidateQueries(); }, onError: (error) => notify(error instanceof Error ? error.message : "Vrijgeven mislukt.", "danger") });
  return <>
    <PageHeader title={text("Diagnostiek", "Diagnostics")} description={text("Werkt er iets niet, dan zie je hier waar het misgaat. Het pakket bevat geen wachtwoorden of sleutels.", "Process, SDK, database and storage status with a redacted troubleshooting export.")} actions={<a className="button button--secondary" href="/api/v1/diagnostics/export">{text("Diagnostiekpakket", "Diagnostics bundle")}</a>} />
    {health.isLoading ? <LoadingGrid count={4} /> : health.error ? <ErrorPanel error={health.error} retry={() => void health.refetch()} /> : null}
    <div className="grid grid--health">{Object.entries(health.data?.components ?? {}).map(([name, component]) => <Card key={name} className="health-card"><div className="health-card__top"><StatusBadge status={component.status} /></div><h2>{componentName(name)}</h2><p>{component.message}</p>{component.connected !== undefined ? <Badge tone={component.connected ? "success" : "warning"}>{component.connected ? "Verbonden" : "Niet verbonden"}</Badge> : null}</Card>)}</div>
    <div className="dashboard-grid"><Card><CardHeader title="Veilige herstelacties" description="Geen van deze acties wijzigt hostdrivers of firmware." /><div className="action-list"><button onClick={() => void health.refetch()}><div><strong>Opnieuw controleren</strong><p>Ververs processen, SDK en opslagstatus.</p></div></button><button onClick={() => clearStop.mutate()}><div><strong>Noodstop vrijgeven</strong><p>Sta nieuwe gevalideerde hardwareopdrachten toe.</p></div></button><a href="/api/v1/diagnostics/export"><div><strong>Diagnostiekpakket downloaden</strong><p>Zonder tokens, sleutels of omgevingsvariabelen.</p></div></a></div></Card>
      <Card><CardHeader title="Veiligheidsgrenzen" /><ul className="check-list"><li>SDK uitsluitend op 127.0.0.1:6742</li><li>Per-device locks en rate limiting</li><li>Identiteitscontrole vóór iedere write</li><li>Secrets uit logs en bundles verwijderd</li><li>Inventory zonder schrijfopdrachten</li></ul></Card></div>
  </>;
}

function componentName(name: string): string { return ({ database: "SQLite-database", storage: "Persistente opslag", openrgb_process: "OpenRGB-proces", "openrgb-local": "OpenRGB SDK", "openrgb-mock": "Mockadapter" } as Record<string, string>)[name] ?? name; }
