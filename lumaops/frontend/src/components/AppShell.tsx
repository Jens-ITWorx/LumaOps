import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArchiveRestore,
  Blocks,
  Cable,
  ChevronLeft,
  CircleGauge,
  ClipboardList,
  Compass,
  Cpu,
  FlaskConical,
  Info,
  Lightbulb,
  Menu,
  Moon,
  Network,
  Orbit,
  Settings,
  Sun,
  WandSparkles,
  X,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { api } from "../api/client";
import { useRealtimeUpdates } from "../api/hooks";
import type { SystemStatus } from "../api/types";
import { useI18n } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { cn } from "../lib/utils";
import { Badge, IconButton, StatusBadge } from "./ui";

const navigation = [
  { to: "/", key: "overview", icon: CircleGauge },
  { to: "/devices", key: "devices", icon: Cpu },
  { to: "/spaces", key: "spaces", icon: Blocks },
  { to: "/scenes", key: "scenes", icon: WandSparkles },
  { to: "/automations", key: "automations", icon: Orbit },
  { to: "/network", key: "network", icon: Network },
  { to: "/connectors", key: "connectors", icon: Cable },
  { to: "/discovery", key: "discovery", icon: Compass },
] as const;

const systemNavigation = [
  { to: "/activity", key: "activity", icon: Activity },
  { to: "/audit", key: "audit", icon: ClipboardList },
  { to: "/diagnostics", key: "diagnostics", icon: FlaskConical },
  { to: "/backups", key: "backups", icon: ArchiveRestore },
  { to: "/settings", key: "settings", icon: Settings },
  { to: "/about", key: "about", icon: Info },
] as const;

export function AppShell() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { t } = useI18n();
  const { resolved, setTheme } = useTheme();
  const system = useQuery({
    queryKey: ["system"],
    queryFn: () => api<SystemStatus>("/api/v1/system"),
    refetchInterval: 30_000,
  });
  useRealtimeUpdates();

  const nav = (items: typeof navigation | typeof systemNavigation) => items.map(({ to, key, icon: Icon }) => (
    <NavLink
      key={to}
      to={to}
      end={to === "/"}
      className={({ isActive }) => cn("nav-link", isActive && "nav-link--active")}
      onClick={() => setOpen(false)}
      title={collapsed ? t(key) : undefined}
    >
      <Icon size={18} aria-hidden />
      <span>{t(key)}</span>
    </NavLink>
  ));

  return (
    <div className={cn("app-shell", collapsed && "app-shell--collapsed")}>
      <aside className={cn("sidebar", open && "sidebar--open")}>
        <div className="brand">
          <span className="brand__mark"><Lightbulb size={20} aria-hidden /></span>
          <div className="brand__text"><strong>LumaOps</strong><span>OpenRGB control plane</span></div>
          <IconButton className="sidebar__close" label={t("closeMenu")} onClick={() => setOpen(false)}><X size={18} /></IconButton>
        </div>
        <nav aria-label="Hoofdnavigatie" className="sidebar__nav">
          <span className="nav-label">Beheer</span>
          {nav(navigation)}
          <span className="nav-label">Systeem</span>
          {nav(systemNavigation)}
        </nav>
        <button className="sidebar__collapse" onClick={() => setCollapsed((value) => !value)}>
          <ChevronLeft size={16} aria-hidden /><span>Navigatie inklappen</span>
        </button>
      </aside>
      {open ? <button className="sidebar-backdrop" aria-label={t("closeMenu")} onClick={() => setOpen(false)} /> : null}
      <div className="app-main">
        <header className="topbar">
          <IconButton className="mobile-menu" label={t("openMenu")} onClick={() => setOpen(true)}><Menu size={20} /></IconButton>
          <div className="topbar__status">
            {system.data ? <StatusBadge status={system.data.health.status} /> : <Badge>Laden…</Badge>}
            <span className="topbar__device-count">{system.data?.devices.online ?? 0} apparaten online</span>
          </div>
          <IconButton label={resolved === "dark" ? "Licht thema" : "Donker thema"} onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}>
            {resolved === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </IconButton>
        </header>
        {system.data?.mock_mode ? <div className="mock-banner"><FlaskConical size={16} /> {t("mockWarning")}</div> : null}
        <main className="page"><Outlet /></main>
      </div>
    </div>
  );
}

