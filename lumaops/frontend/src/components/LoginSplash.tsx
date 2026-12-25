import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import { usePreferences } from "../lib/preferences";

// Before signing in nothing about the real hardware is shown: a table of tubes with one slow evening of light.
const EVENING = ["#ffb45e", "#ff6a3d", "#ff2d6f", "#c41cff", "#5a3bff", "#0a7cff", "#00d0c8", "#ffb45e"];
const STICKS = [0, 1, 2, 3].map((index) => ({ x: 40 + index * 62, y: 40, w: 40, h: 560 }));
const STRIPS = [40, 196, 352].map((y) => ({ x: 312, y, w: 648, h: 88 }));
const SMALL = [{ x: 312, y: 508, w: 304, h: 92 }, { x: 656, y: 508, w: 304, h: 92 }];
const TUBES = [...STICKS, ...STRIPS, ...SMALL];

function SplashLight() {
  const { motion } = usePreferences();
  const tubes = (fill: string) => TUBES.map((tube, index) => <rect key={index} x={tube.x} y={tube.y} width={tube.w} height={tube.h} rx={Math.min(tube.w, tube.h) / 2.4} fill={fill} />);
  return (
    <svg className="splash__art" viewBox="0 0 1000 640" preserveAspectRatio="xMidYMid meet" aria-hidden focusable="false">
      <defs>
        <linearGradient id="splash-light" gradientUnits="userSpaceOnUse" x1="0" y1="120" x2="1000" y2="520" spreadMethod="repeat">
          {EVENING.map((color, index) => <stop key={index} offset={index / (EVENING.length - 1)} stopColor={color} />)}
          {motion ? <animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="1000 0" dur="36s" repeatCount="indefinite" /> : null}
        </linearGradient>
        <linearGradient id="splash-glass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.08" />
        </linearGradient>
        <pattern id="splash-leds" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="7" r="2.2" fill="#fff" fillOpacity="0.22" />
        </pattern>
        <filter id="splash-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="30" /></filter>
        <filter id="splash-soft"><feGaussianBlur stdDeviation="1.4" /></filter>
      </defs>
      <g className="splash__glow" filter="url(#splash-glow)">{tubes("url(#splash-light)")}</g>
      <g>{tubes("url(#splash-light)")}</g>
      <g filter="url(#splash-soft)">{tubes("url(#splash-leds)")}</g>
      <g>{tubes("url(#splash-glass)")}</g>
    </svg>
  );
}

export type AuthStatus = {
  auth_enabled: boolean;
  authenticated: boolean;
  user?: string | null;
  sso?: { enabled: boolean; provider: string | null };
};

/** Reasons the backend sends back as `?aanmelden=` after an SSO attempt. */
const ssoMessages: Record<string, string> = {
  geweigerd: "Je account heeft geen toegang tot LumaOps. Vraag in Authentik toegang tot de beheergroep.",
  verlopen: "De aanmelding is onderbroken of duurde te lang. Probeer het opnieuw.",
  geannuleerd: "Aanmelden is geannuleerd.",
  onbereikbaar: "Authentik is nu niet bereikbaar. Gebruik zo nodig de noodtoegang hieronder.",
  mislukt: "Aanmelden is mislukt. Probeer het opnieuw.",
  uitgeschakeld: "Aanmelden via Authentik is op deze installatie niet ingesteld.",
};

/** Read `?aanmelden=` once and strip it from the address bar, so a reload does not repeat the message. */
function takeSsoReason(): string | null {
  const url = new URL(window.location.href);
  const reason = url.searchParams.get("aanmelden");
  if (!reason) return null;
  url.searchParams.delete("aanmelden");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  return reason;
}

export function LoginSplash({ status }: { status: AuthStatus }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState("");
  const [reason] = useState(takeSsoReason);
  const [redirecting, setRedirecting] = useState(false);
  const sso = status.sso?.enabled ? status.sso.provider ?? "Authentik" : null;
  const next = `${window.location.pathname}${window.location.search}`;
  const ssoHref = `/api/v1/auth/oidc/start?next=${encodeURIComponent(next)}`;

  const login = useMutation({
    mutationFn: () => api<AuthStatus>("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ token }) }),
    onSuccess: async () => {
      setToken("");
      await queryClient.invalidateQueries({ queryKey: ["auth-status"] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    login.mutate();
  }

  const tokenForm = (
    <form onSubmit={submit} className="splash__token">
      <label htmlFor="admin-token">Beheertoken</label>
      <input id="admin-token" type="password" autoComplete="current-password" value={token} onChange={(event) => setToken(event.target.value)} minLength={32} required autoFocus={!sso} />
      {login.isError ? <p className="login-error" role="alert">Aanmelden mislukt. Controleer de token.</p> : null}
      <button className={sso ? "button button--secondary" : "button button--primary"} type="submit" disabled={login.isPending}>{login.isPending ? "Aanmelden…" : "Aanmelden"}</button>
    </form>
  );

  return (
    <main className="splash">
      <section className="splash__card" aria-labelledby="splash-title">
        <div className="splash__brand"><span className="mark mark--splash" aria-hidden><i /><i /><i /><i /><i /></span><span>LumaOps</span></div>
        <div className="splash__intro">
          <h1 id="splash-title">Welkom terug</h1>
          <p>Meld je aan om het licht van je setup te regelen: elke led, je scènes en de planning.</p>
        </div>
        <div className="splash__go">
          {reason ? <p className="splash__notice" role="alert">{ssoMessages[reason] ?? ssoMessages.mislukt}</p> : null}
          {sso ? (
            <>
              <a className="button button--primary splash__sso" href={ssoHref} aria-busy={redirecting || undefined} onClick={() => setRedirecting(true)}>{redirecting ? `Doorsturen naar ${sso}…` : `Aanmelden met ${sso}`}</a>
              <details className="splash__fallback">
                <summary>Noodtoegang met beheertoken</summary>
                {tokenForm}
              </details>
            </>
          ) : tokenForm}
        </div>
        <p className="splash__foot">Alleen beheerders van deze installatie kunnen aanmelden. Zonder aanmelding verandert er niets aan je hardware.</p>
      </section>
      <div className="splash__light"><SplashLight /></div>
    </main>
  );
}
