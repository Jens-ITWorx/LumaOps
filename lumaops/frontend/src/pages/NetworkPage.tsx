import { useVisibleDevicesQuery } from "../lib/inventory";
import { Badge, Card, CardHeader, EmptyState, PageHeader, RouteTabs } from "../components/ui";
import { useI18n } from "../lib/i18n";

const protocols = [
  ["DDP", "UDP 4048", "Handmatig"], ["E1.31 / sACN", "UDP 5568", "Unicast / multicast"],
  ["Philips Hue", "HTTP + entertainment", "Bridge discovery"], ["Philips WiZ", "UDP 38899", "LAN discovery"],
  ["Nanoleaf", "HTTP + UDP", "Discovery / token"], ["LIFX", "UDP 56700", "LAN discovery"],
  ["Govee", "UDP 4001–4003", "Multicast"], ["Kasa", "TCP 9999", "LAN"],
  ["Yeelight", "TCP 55443", "LAN discovery"], ["Espurna", "HTTP/TCP", "Handmatig + API-key"],
  ["Elgato", "HTTP 9123", "mDNS / LAN"],
];

export function NetworkPage() {
  const { text } = useI18n();
  const devices = useVisibleDevicesQuery();
  const networkDevices = devices.data?.items.filter((device) => device.ip_address || device.source !== "openrgb") ?? [];
  return <>
    <PageHeader title={text("Koppelingen", "Integrations")} description={text("Netwerkapparaten die OpenRGB aanstuurt. Elk apparaat heeft één eigenaar.", "OpenRGB network controllers with explicit ownership.")} />
    <RouteTabs label="Koppelingen" items={[{ to: "/connectors", label: "Connectoren" }, { to: "/network", label: "Netwerk" }, { to: "/discovery", label: "Discovery" }]} />
    <div className="alert alert--info"><div><strong>Dubbele aansturing wordt voorkomen</strong><p>Kies per fysiek apparaat één eigenaar: OpenRGB, native connector, Home Assistant of onbeheerd.</p></div></div>
    <section className="section-block"><div className="section-heading"><div><h2>Gevonden netwerkapparaten</h2><p>Apparaten met een IP-adres of externe connectorbron.</p></div></div>{networkDevices.length ? <div className="grid grid--cards">{networkDevices.map((device) => <Card key={device.id} className="network-device"><div><h3>{device.alias || device.name}</h3><p>{device.ip_address || device.source}</p></div><Badge tone={device.online ? "success" : "neutral"}>{device.online ? "online" : "offline"} · {device.owner}</Badge></Card>)}</div> : <EmptyState title="Nog geen netwerkapparaten" description="Activeer discovery of voeg een ondersteund doel handmatig toe via OpenRGB." />}</section>
    <Card><CardHeader title="Ondersteund door OpenRGB 1.0rc3" description="Discovery kan host networking nodig hebben; de SDK blijft altijd loopback-only." /><div className="table-wrap"><table><thead><tr><th>Familie</th><th>Transport</th><th>Toevoegen</th></tr></thead><tbody>{protocols.map(([name, transport, discovery]) => <tr key={name}><td>{name}</td><td>{transport}</td><td>{discovery}</td></tr>)}</tbody></table></div></Card>
  </>;
}
