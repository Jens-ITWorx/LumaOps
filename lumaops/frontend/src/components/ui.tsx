import { useEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { NavLink } from "react-router-dom";
import type { HealthStatus } from "../api/types";
import { useI18n } from "../lib/i18n";
import { statusInfo, type Tone, describeError } from "../lib/status";
import { cn } from "../lib/utils";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "primary",
  className,
  children,
  busy,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; busy?: boolean }) {
  return (
    <button {...props} className={cn("button", `button--${variant}`, busy && "button--busy", className)} disabled={busy || props.disabled} aria-busy={busy || undefined}>
      {children}
    </button>
  );
}

export function IconButton({ label, children, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button className={cn("icon-button", className)} aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}

/** A block of content on the table: opened by a rule, never boxed in. */
export function Card({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("card", className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="card__header">
      <div>
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent";
const badgeTone: Record<BadgeTone, Tone> = { neutral: "idle", success: "live", warning: "warn", danger: "fail", accent: "focus" };

/** Plain words. Only trouble gets a colour, and never without saying what it is. */
export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={cn("tag", `tag--${badgeTone[tone]}`)}>{children}</span>;
}

/** Status in words, from the shared vocabulary. */
export function StatusTag({ status, label }: { status: string | null | undefined; label?: string }) {
  const info = statusInfo(status);
  return <span className={cn("tag", `tag--${info.tone}`)}>{label ?? info.label}</span>;
}

export function StatusBadge({ status }: { status: HealthStatus }) {
  const { t } = useI18n();
  const tones: Record<HealthStatus, Tone> = { healthy: "live", degraded: "warn", unhealthy: "fail", unknown: "idle" };
  return <span className={cn("tag", `tag--${tones[status] ?? "idle"}`)}>{t(status in tones ? status : "unknown")}</span>;
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn("input", props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn("input", props.className)} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
      {hint ? <span className="field__hint">{hint}</span> : null}
    </label>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description ? <p className="lead">{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, meta, action, children, className }: { title: string; meta?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("section", className)} aria-label={title}>
      <div className="section__head">
        <h2>{title}</h2>
        {meta ? <span className="section__meta">{meta}</span> : null}
        {action ? <div className="section__action">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Actions that are not needed every day, behind one word. Closes on choice, Esc and outside clicks. */
export function Menu({ label, name, children, className }: { label: string; name?: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = () => ref.current?.removeAttribute("open");
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !ref.current?.contains(event.target)) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", escape); };
  }, []);
  return (
    <details className={cn("menu", className)} ref={ref}>
      {/* Named menus are the recurring "more actions" of one thing: three dots say that with less noise. */}
      {name ? <summary className="button button--ghost menu__dots" aria-label={name} title={label}><i aria-hidden /></summary> : <summary className="button button--ghost">{label}</summary>}
      <div className="menu__panel">{children}</div>
    </details>
  );
}

/** One action inside a Menu. */
export function MenuItem({ danger = false, children, onClick, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return <button type="button" {...props} className={cn("menu__item", danger && "menu__item--danger")} onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); onClick?.(event); }}>{children}</button>;
}

/** Route-backed tabs for pages that share one section (Log, Koppelingen). */
export function RouteTabs({ items, label }: { items: Array<{ to: string; label: string }>; label: string }) {
  return (
    <nav className="route-tabs" aria-label={label}>
      {items.map((item) => <NavLink key={item.to} to={item.to} className={({ isActive }) => cn("route-tabs__item", isActive && "active")}>{item.label}</NavLink>)}
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function LoadingGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid--cards" aria-label="Laden" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} className="skeleton-card">
          <Skeleton className="skeleton--short" />
          <Skeleton />
          <Skeleton className="skeleton--medium" />
        </Card>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorPanel({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useI18n();
  const message = describeError(error);
  return (
    <div className="alert alert--danger" role="alert">
      <div>
        <strong>Deze gegevens konden niet worden geladen.</strong>
        <p>{message}</p>
      </div>
      {retry ? (
        <Button variant="secondary" onClick={retry}>
          {t("retry")}
        </Button>
      ) : null}
    </div>
  );
}
