import { useMutation } from "@tanstack/react-query";
import { api } from "../api/client";
import { useToast } from "../components/Toast";
import { Button, Card, CardHeader, Field, PageHeader, Select } from "../components/ui";
import { useI18n } from "../lib/i18n";
import { useTheme, type Theme } from "../lib/theme";

export function SettingsPage() {
  const { language, setLanguage, text } = useI18n();
  const { theme, setTheme } = useTheme();
  const { notify } = useToast();
  const save = useMutation({ mutationFn: ({ key, value }: { key: string; value: unknown }) => api(`/api/v1/settings/${key}`, { method: "PUT", body: JSON.stringify({ value }) }), onSuccess: () => notify("Instelling opgeslagen."), onError: (error) => notify(error instanceof Error ? error.message : "Opslaan mislukt.", "danger") });
  return <>
    <PageHeader title={text("Instellingen", "Settings")} description={text("Taal en weergave gelden voor deze browser. De rest stel je in bij de container.", "Interface preferences apply locally; deployment-critical values remain in the container environment.")} actions={<Button onClick={() => { save.mutate({ key: "language", value: language }); save.mutate({ key: "theme", value: theme }); }} busy={save.isPending}>{text("Opslaan", "Save")}</Button>} />
    <div className="settings-grid"><Card><CardHeader title="Weergave" description="Wordt in deze browser onthouden." /><div className="form-stack"><Field label="Taal"><div className="setting-select"><Select value={language} onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "nl")}><option value="nl">Nederlands</option><option value="en">English</option></Select></div></Field><Field label="Thema"><div className="theme-options">{(["light", "dark", "system"] as Theme[]).map((item) => <button className={theme === item ? "active" : ""} aria-pressed={theme === item} onClick={() => setTheme(item)} key={item}><span>{item === "light" ? "Dagtafel" : item === "dark" ? "Nachttafel" : "Zoals mijn toestel"}</span></button>)}</div></Field></div></Card>
      <Card><CardHeader title="Netwerk & beveiliging" description="Alleen ter info. Aanpassen doe je in de containerinstellingen van Unraid." /><dl className="properties"><div><dt>Webinterface</dt><dd>0.0.0.0, poort via APP_PORT</dd></div><div><dt>OpenRGB SDK</dt><dd>127.0.0.1:6742, niet gepubliceerd</dd></div><div><dt>Externe toegang</dt><dd>Standaard uit</dd></div></dl><p className="mini-warning">Forwarded headers worden alleen van expliciet vertrouwde proxy-adressen geaccepteerd.</p></Card></div>
  </>;
}
