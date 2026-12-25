import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api/client";
import type { SetupState } from "./api/types";
import { AppShell } from "./components/AppShell";
import { LoginSplash, type AuthStatus } from "./components/LoginSplash";


const AboutPage = lazy(() => import("./pages/AboutPage").then((module) => ({ default: module.AboutPage })));
const ActivityPage = lazy(() => import("./pages/ActivityPage").then((module) => ({ default: module.ActivityPage })));
const AutomationsPage = lazy(() => import("./pages/AutomationsPage").then((module) => ({ default: module.AutomationsPage })));
const BackupsPage = lazy(() => import("./pages/BackupsPage").then((module) => ({ default: module.BackupsPage })));
const ConnectorsPage = lazy(() => import("./pages/ConnectorsPage").then((module) => ({ default: module.ConnectorsPage })));
const DeviceDetailPage = lazy(() => import("./pages/DeviceDetailPage").then((module) => ({ default: module.DeviceDetailPage })));
const DeviceGroupPage = lazy(() => import("./pages/DeviceGroupPage").then((module) => ({ default: module.DeviceGroupPage })));
const DevicesPage = lazy(() => import("./pages/DevicesPage").then((module) => ({ default: module.DevicesPage })));
const DiagnosticsPage = lazy(() => import("./pages/DiagnosticsPage").then((module) => ({ default: module.DiagnosticsPage })));
const DiscoveryPage = lazy(() => import("./pages/DiscoveryPage").then((module) => ({ default: module.DiscoveryPage })));
const NetworkPage = lazy(() => import("./pages/NetworkPage").then((module) => ({ default: module.NetworkPage })));
const OverviewPage = lazy(() => import("./pages/OverviewPage").then((module) => ({ default: module.OverviewPage })));
const ScenesPage = lazy(() => import("./pages/ScenesPage").then((module) => ({ default: module.ScenesPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((module) => ({ default: module.SettingsPage })));
const SetupPage = lazy(() => import("./pages/SetupPage").then((module) => ({ default: module.SetupPage })));
const SystemPage = lazy(() => import("./pages/SystemPage").then((module) => ({ default: module.SystemPage })));
const SpacesPage = lazy(() => import("./pages/SpacesPage").then((module) => ({ default: module.SpacesPage })));

export function App() {
  return (
    <AuthGate>
    <Suspense fallback={<div className="app-loading"><span className="mark mark--loading" aria-hidden /><p>Pagina laden…</p></div>}>
    <Routes>
      <Route path="/setup" element={<SetupPage />} />
      <Route element={<SetupGate />}>
        <Route index element={<OverviewPage />} />
        <Route path="system" element={<SystemPage />} />
        <Route path="devices" element={<DevicesPage />} />
        <Route path="devices/:deviceId" element={<DeviceDetailPage />} />
        <Route path="device-groups/:groupId" element={<DeviceGroupPage />} />
        <Route path="spaces" element={<SpacesPage />} />
        <Route path="scenes" element={<ScenesPage />} />
        <Route path="automations" element={<AutomationsPage />} />
        <Route path="network" element={<NetworkPage />} />
        <Route path="connectors" element={<ConnectorsPage />} />
        <Route path="discovery" element={<DiscoveryPage />} />
        <Route path="activity" element={<ActivityPage mode="activity" />} />
        <Route path="audit" element={<ActivityPage mode="audit" />} />
        <Route path="diagnostics" element={<DiagnosticsPage />} />
        <Route path="backups" element={<BackupsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="about" element={<AboutPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
    </AuthGate>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const status = useQuery({
    queryKey: ["auth-status"],
    queryFn: () => api<AuthStatus>("/api/v1/auth/status"),
    staleTime: 30_000,
  });

  if (status.isLoading) {
    return <div className="app-loading"><span className="mark mark--loading" aria-hidden /><p>Beveiligde sessie controleren…</p></div>;
  }
  if (status.isError) {
    return <main className="app-loading" role="alert"><h1>LumaOps is niet bereikbaar</h1><p>Controleer of de container draait en vernieuw deze pagina.</p></main>;
  }
  if (status.data?.auth_enabled && !status.data.authenticated) {
    return <LoginSplash status={status.data} />;
  }
  return children;
}

function SetupGate() {
  const location = useLocation();
  const setup = useQuery({ queryKey: ["setup"], queryFn: () => api<SetupState>("/api/v1/setup"), staleTime: 30_000 });
  if (setup.isLoading) return <div className="app-loading"><span className="mark mark--loading" aria-hidden /><p>LumaOps voorbereiden…</p></div>;
  if (setup.data && !setup.data.completed) return <Navigate to="/setup" replace state={{ from: location.pathname }} />;
  return <AppShell />;
}
