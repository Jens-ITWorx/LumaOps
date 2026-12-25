import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { ComponentHealth } from "../api/types";
import { useToast } from "../components/Toast";
import { Badge, Button, Card, CardHeader, ErrorPanel, LoadingGrid, PageHeader, RouteTabs, StatusBadge } from "../components/ui";
import { useI18n } from "../lib/i18n";

interface Connector { id: string; kind: string; configuration_schema: { warning?: string }; health: ComponentHealth }

export function ConnectorsPage() {
  const { text } = useI18n();
  const { notify } = useToast();
  const query = useQuery({ queryKey: ["connectors"], queryFn: () => api<Connector[]>("/api/v1/connectors") });
  const test = useMutation({ mutationFn: (id: string) => api<ComponentHealth>(`/api/v1/connectors/${id}/test`, { method: "POST" }), onSuccess: (health) => notify(health.connected ? "Verbindingstest geslaagd." : health.message, health.connected ? "success" : "danger"), onError: (error) => notify(error instanceof Error ? error.message : "Verbindingstest mislukt.", "danger") });
  return <>
    <PageHeader title={text("Koppelingen", "Integrations")} description={text("Alle hardware loopt via OpenRGB. Andere koppelingen staan uit.", "One capability model for OpenRGB; native integrations stay off by default.")} />
    <RouteTabs label="Koppelingen" items={[{ to: "/connectors", label: "Connectoren" }, { to: "/network", label: "Netwerk" }, { to: "/discovery", label: "Discovery" }]} />
    {query.isLoading ? <LoadingGrid count={2} /> : query.error ? <ErrorPanel error={query.error} retry={() => void query.refetch()} /> : <div className="grid grid--connectors">{query.data?.map((connector) => <Card key={connector.id} className="connector-card"><CardHeader title={connector.id === "openrgb-local" ? "OpenRGB Core" : connector.kind} description={connector.kind === "openrgb" ? "Primaire hardware-engine · SDK protocol 5" : "Expliciete testadapter"} action={<StatusBadge status={connector.health.status} />} /><div className="connector-hero"><div><strong>{connector.health.connected ? "Verbonden" : "Niet verbonden"}</strong><p>{connector.health.message}</p></div></div><div className="connector-meta"><div><span>Type</span><strong>{connector.kind}</strong></div><div><span>Authenticatie</span><strong>{connector.kind === "openrgb" ? "Loopback" : "Niet vereist"}</strong></div></div>{connector.configuration_schema.warning ? <div className="mini-warning">{connector.configuration_schema.warning}</div> : null}<Button variant="secondary" onClick={() => test.mutate(connector.id)} busy={test.isPending && test.variables === connector.id}>Verbinding testen</Button></Card>)}</div>}
    <section className="section-block"><div className="section-heading"><div><h2>Later mogelijk</h2><p>Deze koppelingen zijn voorbereid, maar nog niet te gebruiken.</p></div></div><div className="grid grid--cards">{[["WLED", "JSON API, segmenten, effecten en presets"], ["Home Assistant", "REST, WebSocket en geselecteerde light-entiteiten"], ["MQTT", "Generieke toekomstige event- en statebridge"]].map(([name, description]) => <Card key={name} className="planned-connector"><div><h3>{name}</h3><p>{description}</p></div><Badge>Niet actief · contract voorbereid</Badge></Card>)}</div></section>
  </>;
}
