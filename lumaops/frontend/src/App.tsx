import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api/client";
import type { SetupState } from "./api/types";
import { AppShell } from "./components/AppShell";

type AuthStatus = { auth_enabled: boolean; authenticated: boolean };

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
const SpacesPage = lazy(() => import("./pages/SpacesPage").then((module) => ({ default: module.SpacesPage })));

export function App() {
  return (
    <AuthGate>
    <Suspense fallback={<div className="app-loading"><span className="brand__mark" /><p>Pagina laden…</p></div>}>
    <Routes>
      <Route path="/setup" element={<SetupPage />} />
      <Route element={<SetupGate />}>
        <Route index element={<OverviewPage />} />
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
  const queryClient = useQueryClient();
  const [token, setToken] = useState("");
  const status = useQuery({
    queryKey: ["auth-status"],
    queryFn: () => api<AuthStatus>("/api/v1/auth/status"),
    staleTime: 30_000,
  });
  const login = useMutation({
    mutationFn: () => api<AuthStatus>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
    onSuccess: async () => {
      setToken("");
      await queryClient.invalidateQueries({ queryKey: ["auth-status"] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    login.mutate();
  }

  if (status.isLoading) {
    return <div className="app-loading"><span className="brand__mark" /><p>Beveiligde sessie controleren…</p></div>;
  }
  if (status.isError) {
    return <main className="login-shell"><section className="login-panel" role="alert"><h1>LumaOps is niet bereikbaar</h1><p>Controleer de server en vernieuw deze pagina.</p></section></main>;
  }
  if (status.data?.auth_enabled && !status.data.authenticated) {
    return (
      <main className="login-shell">
        <section className="login-panel">
          <span className="brand__mark" aria-hidden />
          <div><h1>Aanmelden bij LumaOps</h1><p>Voer de beheertoken van deze installatie in.</p></div>
          <form onSubmit={submit}>
            <label htmlFor="admin-token">Beheertoken</label>
            <input id="admin-token" type="password" autoComplete="current-password" value={token} onChange={(event) => setToken(event.target.value)} minLength={32} required autoFocus />
            {login.isError ? <p className="login-error" role="alert">Aanmelden mislukt. Controleer de token.</p> : null}
            <button className="button button--primary" type="submit" disabled={login.isPending}>{login.isPending ? "Aanmelden…" : "Aanmelden"}</button>
          </form>
        </section>
      </main>
    );
  }
  return children;
}

function SetupGate() {
  const location = useLocation();
  const setup = useQuery({ queryKey: ["setup"], queryFn: () => api<SetupState>("/api/v1/setup"), staleTime: 30_000 });
  if (setup.isLoading) return <div className="app-loading"><span className="brand__mark" /><p>LumaOps voorbereiden…</p></div>;
  if (setup.data && !setup.data.completed) return <Navigate to="/setup" replace state={{ from: location.pathname }} />;
  return <AppShell />;
}
