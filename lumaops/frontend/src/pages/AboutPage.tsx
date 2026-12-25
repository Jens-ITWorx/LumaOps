import { Card, CardHeader, PageHeader } from "../components/ui";
import { useI18n } from "../lib/i18n";

export function AboutPage() {
  const { text } = useI18n();
  return <>
    <PageHeader title={text("Over LumaOps", "About LumaOps")} description={text("Alle leds in huis op één tafel, aangestuurd door OpenRGB.", "A personal control platform that keeps OpenRGB as its real hardware engine.")} />
    <div className="about-hero"><div><h2>LumaOps 0.1.0</h2><p>Gebouwd rond OpenRGB 1.0rc3, SDK protocol 5 en Plugin API 4.</p></div></div>
    <div className="grid grid--cards"><Card><CardHeader title="Architectuur" /><ul className="icon-list"><li>Eén productiecontainer</li><li>FastAPI + React + TypeScript</li><li>OpenRGB-bron als onderhoudbare upstream</li></ul></Card><Card><CardHeader title="Licentie" /><ul className="icon-list"><li>GPL-2.0-or-later gecombineerd werk</li><li>Bron en buildinstructies mee distribueren</li><li>Bestaande copyright- en SPDX-headers behouden</li></ul></Card></div>
    <Card className="credits"><CardHeader title="Dank aan OpenRGB" description="LumaOps vervangt OpenRGB niet. De volwassen controller- en detectorlaag blijft verantwoordelijk voor hardwarecommunicatie." /><p>De LumaOps-servicelaag spreekt uitsluitend via de lokale SDK-v5-grens, met aanvullende identiteit-, capability- en veiligheidscontroles.</p></Card>
  </>;
}
