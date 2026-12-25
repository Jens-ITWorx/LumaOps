import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { api } from "../api/client";
import type { SystemStatus } from "../api/types";
import { useInventory, useSystemQuery } from "../lib/inventory";
import { LiveProvider } from "../lib/live";
import { usePreferences } from "../lib/preferences";
import { describeError, healthIssues } from "../lib/status";
import { useTheme } from "../lib/theme";
import { cn } from "../lib/utils";
import { ConfirmDialog } from "./ConfirmDialog";
import { InspectorProvider, InspectorSlot, useInspector } from "./Inspector";
import { LightMark } from "./LightMark";
import type { AuthStatus } from "./LoginSplash";
import { useToast } from "./Toast";
import { LoadingGrid, Menu } from "./ui";

const primary = [
  { to: "/", label: "Licht", match: ["/"] },
  { to: "/scenes", label: "Scènes", match: ["/scenes"] },
  { to: "/automations", label: "Planning", match: ["/automations"] },
  { to: "/spaces", label: "Ruimtes", match: ["/spaces"] },
  { to: "/system", label: "Systeem", match: ["/system", "/devices", "/device-groups", "/activity", "/audit", "/connectors", "/network", "/discovery", "/diagnostics", "/backups", "/settings", "/about"] },
] as const;

const system = [
  { to: "/system", label: "Status", match: ["/system"] },
  { to: "/devices", label: "Apparaten", match: ["/devices", "/device-groups"] },
  { to: "/activity", label: "Log", match: ["/activity", "/audit"] },
  { to: "/connectors", label: "Koppelingen", match: ["/connectors", "/network", "/discovery"] },
  { to: "/diagnostics", label: "Diagnostiek", match: ["/diagnostics"] },
  { to: "/backups", label: "Back-ups", match: ["/backups"] },
  { to: "/settings", label: "Instellingen", match: ["/settings"] },
  { to: "/about", label: "Over", match: ["/about"] },
] as const;

export function AppShell() {
  return (
    <LiveProvider>
      <InspectorProvider>
        <Shell />
      </InspectorProvider>
    </LiveProvider>
  );
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function Shell() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { motion, setMotion, presentation, setPresentation } = usePreferences();
  const inspector = useInspector();
  const systemQuery = useSystemQuery();
  const { figures } = useInventory();
  const [confirmStop, setConfirmStop] = useState(false);
  const status = systemQuery.data;
  const stopped = Boolean(status?.emergency_stop);

  const emergency = useMutation({
    mutationFn: (active: boolean) => api(`/api/v1/commands/emergency-stop`, { method: active ? "POST" : "DELETE" }),
    onSuccess: (_, active) => { notify(active ? "Noodstop actief. Nieuwe opdrachten naar de hardware worden geblokkeerd." : "Noodstop vrijgegeven."); void queryClient.invalidateQueries(); },
    onError: (error) => notify(`Noodstop mislukt. ${describeError(error)}`, "danger"),
  });
  const power = useMutation({
    mutationFn: async (on: boolean) => {
      if (!on) { await api("/api/v1/commands/all-off", { method: "POST" }); return; }
      const results = await Promise.allSettled(figures.writable.filter((device) => device.capabilities.power && !device.exclude_global).map((device) => api(`/api/v1/devices/${device.id}/state`, { method: "POST", body: JSON.stringify({ state: { power: true } }) })));
      const failed = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (failed) throw failed.reason;
    },
    onError: (error, on) => notify(`Alles ${on ? "aan" : "uit"} is niet gelukt. ${describeError(error)}`, "danger"),
    onSettled: () => void queryClient.invalidateQueries(),
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!document.querySelector("dialog[open]") && inspector.current) inspector.close();
        return;
      }
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "/") {
        const search = document.querySelector<HTMLInputElement>("[data-search]");
        if (search) { event.preventDefault(); search.focus(); }
      } else if (event.key === "m") setMotion(!motion);
      else if (event.key === "p") setPresentation(!presentation);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspector, motion, presentation, setMotion, setPresentation]);

  useEffect(() => { window.scrollTo?.(0, 0); }, [location.pathname]);

  const isActive = (match: readonly string[]) => match.some((path) => path === "/" ? location.pathname === "/" : location.pathname.startsWith(path));
  const inSystem = isActive(primary[4].match);
  const troubles = healthIssues(status?.health.components).length + (status?.warnings ?? []).length;
  const allDark = figures.online > 0 && figures.litLeds === 0;

  const content = <main className={cn("page", location.pathname === "/" && "page--light")} id="main"><Suspense fallback={<LoadingGrid count={3} />}><Outlet /></Suspense></main>;

  return (
    <div className="shell">
      <header className="top">
        <Link className="top__brand" to="/" aria-label="LumaOps, naar het licht"><LightMark /><span>LumaOps</span></Link>
        <nav className="top__nav" aria-label="Hoofdmenu">
          {primary.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === "/"} className={cn(isActive(item.match) && "active")} aria-current={isActive(item.match) ? "page" : undefined}>
              <span>{item.label}{item.to === "/system" && troubles ? <span className="top__count" aria-label={`, ${troubles} ${troubles === 1 ? "aandachtspunt" : "aandachtspunten"}`}>{troubles}</span> : null}</span>
            </NavLink>
          ))}
        </nav>
        <div className="top__end">
          {status?.mock_mode ? <span className="top__mode" title="Opdrachten bereiken geen echte hardware.">Testmodus</span> : null}
          <More />
          <button type="button" className="button button--secondary" onClick={() => power.mutate(allDark)} disabled={stopped || power.isPending || !status}>{allDark ? "Alles aan" : "Alles uit"}</button>
          {stopped
            ? <button type="button" className="button button--danger" onClick={() => emergency.mutate(false)} disabled={emergency.isPending}>Vrijgeven</button>
            : <button type="button" className="button button--secondary button--stop" onClick={() => setConfirmStop(true)} disabled={!status}>Noodstop</button>}
        </div>
      </header>
      <ShellNotice status={status} unreachable={systemQuery.isError} />
      {inSystem ? (
        <div className="system">
          <nav className="rail" aria-label="Systeem">
            {system.map((item) => <NavLink key={item.to} to={item.to} className={cn(isActive(item.match) && "active")} aria-current={isActive(item.match) ? "page" : undefined}>{item.label}</NavLink>)}
          </nav>
          {content}
        </div>
      ) : content}
      <InspectorSlot />
      <ConfirmDialog
        open={confirmStop}
        title="Noodstop activeren?"
        description="LumaOps schakelt alle geschikte apparaten één keer uit en blokkeert daarna elke nieuwe opdracht, tot je de noodstop vrijgeeft."
        confirmLabel="Noodstop activeren"
        danger
        busy={emergency.isPending}
        onClose={() => setConfirmStop(false)}
        onConfirm={() => { setConfirmStop(false); emergency.mutate(true); }}
      />
    </div>
  );
}

/** Only speaks when the table cannot be trusted at face value. */
function ShellNotice({ status, unreachable }: { status?: SystemStatus; unreachable: boolean }) {
  if (unreachable) return <p className="notice notice--fail" role="alert">De server antwoordt niet. Je ziet de laatst bekende stand.</p>;
  if (status?.emergency_stop) return <p className="notice notice--fail" role="alert">Noodstop actief. Nieuwe opdrachten naar de hardware worden geblokkeerd.</p>;
  return null;
}

function More() {
  const queryClient = useQueryClient();
  const { resolved, setTheme } = useTheme();
  const { motion, setMotion, presentation, setPresentation } = usePreferences();
  const auth = useQuery({ queryKey: ["auth-status"], queryFn: () => api<AuthStatus>("/api/v1/auth/status"), staleTime: 30_000 });

  const signOut = async () => {
    await api("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    // Back to the sign-in screen at once; drop everything cached under the old session.
    if (auth.data) queryClient.setQueryData<AuthStatus>(["auth-status"], { ...auth.data, authenticated: false, user: null });
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth-status" });
  };
  const who = auth.data?.user?.startsWith("oidc:") ? auth.data.user.slice(5) : "beheertoken";

  return (
    <Menu label="Weergave">
        <MenuSwitch label="Nachttafel" checked={resolved === "dark"} onChange={(on) => setTheme(on ? "dark" : "light")} />
        <MenuSwitch label="Beweging" hint="M" checked={motion} onChange={setMotion} />
        <MenuSwitch label="Presentatie" hint="P" checked={presentation} onChange={setPresentation} />
        {auth.data?.auth_enabled && auth.data.authenticated ? <button type="button" className="menu__item menu__item--split" onClick={() => void signOut()}><span>Afmelden</span><small>{who}</small></button> : null}
    </Menu>
  );
}

function MenuSwitch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} className="menu__item" onClick={() => onChange(!checked)}><span>{label}</span>{hint ? <small aria-hidden>{hint}</small> : null}<i aria-hidden /></button>;
}
