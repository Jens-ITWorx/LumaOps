import {
  AlertTriangle,
  CheckCircle2,
  CircleHelp,
  Info,
  LoaderCircle,
  RefreshCw,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";
import type { HealthStatus } from "../api/types";
import { useI18n } from "../lib/i18n";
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
    <button className={cn("button", `button--${variant}`, className)} disabled={busy || props.disabled} {...props}>
      {busy ? <LoaderCircle className="spin" size={16} aria-hidden /> : null}
      {children}
    </button>
  );
}

export function IconButton({ label, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button className="icon-button" aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("card", className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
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

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "success" | "warning" | "danger" | "accent";
  children: ReactNode;
}) {
  return <span className={cn("badge", `badge--${tone}`)}>{children}</span>;
}

export function StatusBadge({ status }: { status: HealthStatus }) {
  const { t } = useI18n();
  const mapping: Record<HealthStatus, { icon: LucideIcon; tone: "success" | "warning" | "danger" | "neutral" }> = {
    healthy: { icon: CheckCircle2, tone: "success" },
    degraded: { icon: AlertTriangle, tone: "warning" },
    unhealthy: { icon: XCircle, tone: "danger" },
    unknown: { icon: CircleHelp, tone: "neutral" },
  };
  const item = mapping[status];
  const Icon = item.icon;
  return (
    <Badge tone={item.tone}>
      <Icon size={13} aria-hidden /> {t(status)}
    </Badge>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("input", props.className)} {...props} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn("input", props.className)} {...props} />;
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

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function LoadingGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid--cards" aria-label="Laden">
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
  icon: Icon = Info,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon"><Icon size={24} aria-hidden /></span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorPanel({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useI18n();
  const message = error instanceof Error ? error.message : "Onbekende fout";
  return (
    <div className="alert alert--danger" role="alert">
      <XCircle size={20} aria-hidden />
      <div>
        <strong>Deze gegevens konden niet worden geladen.</strong>
        <p>{message}</p>
      </div>
      {retry ? (
        <Button variant="secondary" onClick={retry}>
          <RefreshCw size={16} aria-hidden /> {t("retry")}
        </Button>
      ) : null}
    </div>
  );
}

export function Stat({ label, value, detail, icon: Icon }: { label: string; value: ReactNode; detail?: string; icon: LucideIcon }) {
  return (
    <Card className="stat">
      <span className="stat__icon"><Icon size={20} aria-hidden /></span>
      <div><span className="stat__label">{label}</span><strong>{value}</strong>{detail ? <small>{detail}</small> : null}</div>
    </Card>
  );
}

