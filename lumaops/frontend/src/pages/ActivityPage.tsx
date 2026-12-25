import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "../api/client";
import type { Activity as ActivityRecord, Page } from "../api/types";
import { useInspector } from "../components/Inspector";
import { EmptyState, ErrorPanel, Input, LoadingGrid, PageHeader, RouteTabs, StatusTag } from "../components/ui";
import { formatDateTime, formatTime, plural } from "../lib/format";
import { actionLabel } from "../lib/status";
import { cn } from "../lib/utils";

interface AuditRecord { id: string; actor: string; action: string; resource_type: string; resource_id: string | null; outcome: string; created_at: string; request_id: string }

const tabs = [{ to: "/activity", label: "Activiteit" }, { to: "/audit", label: "Auditlog" }];
const LIMIT = 300;

function KV({ rows }: { rows: Array<[string, React.ReactNode]> }) {
  return <dl className="kv">{rows.map(([label, value]) => <div className="kv__row" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function ActivityPage({ mode }: { mode: "activity" | "audit" }) {
  const [search, setSearch] = useState("");
  const inspector = useInspector();
  const query = useQuery({ queryKey: [mode], queryFn: () => api<Page<ActivityRecord | AuditRecord>>(`/api/v1/${mode}?limit=${LIMIT}`) });
  const isAudit = mode === "audit";
  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? items.filter((record) => JSON.stringify(record).toLowerCase().includes(term)) : items;
  }, [items, search]);
  const total = query.data?.total ?? 0;

  const openActivity = (record: ActivityRecord) => inspector.open({ id: record.id, title: record.title, body: <KV rows={[["Tijdstip", <span className="num">{formatDateTime(record.created_at)}</span>], ["Ernst", <StatusTag status={record.severity} />], ["Categorie", record.category], ["Bericht", record.message]]} /> });
  const openAudit = (record: AuditRecord) => inspector.open({ id: record.id, title: actionLabel(record.action), body: <KV rows={[["Tijdstip", <span className="num">{formatDateTime(record.created_at)}</span>], ["Resultaat", <StatusTag status={record.outcome} />], ["Actor", record.actor], ["Actie", <span className="mono">{record.action}</span>], ["Doel", <span className="mono">{record.resource_type}{record.resource_id ? ` ${record.resource_id}` : ""}</span>], ["Request-id", <span className="mono">{record.request_id}</span>]]} /> });

  return <>
    <PageHeader
      title="Log"
    />
    <RouteTabs label="Logweergave" items={tabs} />
    <div className="toolbar">
      <div className="search"><Input aria-label="Log doorzoeken" data-search placeholder="Doorzoek gebeurtenissen" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {query.data && items.length ? <span className="toolbar__count num">{search ? `${filtered.length} van ${items.length} geladen` : plural(items.length, "regel", "regels")}{total > items.length ? `, nieuwste ${items.length} van ${total}` : ""}</span> : null}
    </div>
    {query.isLoading ? <LoadingGrid count={3} /> : query.error ? <ErrorPanel error={query.error} retry={() => void query.refetch()} /> : filtered.length ? (
      <div className="event-list">
        {filtered.map((record) => {
          if (isAudit) {
            const item = record as AuditRecord;
            return <button key={item.id} className={cn("event-row", inspector.current?.id === item.id && "event-row--selected")} onClick={() => openAudit(item)}>
              <span className="num">{formatTime(item.created_at)}</span>
              <span className="event-row__main"><strong>{actionLabel(item.action)}</strong><p className="reveal">{item.actor}, {item.resource_type} {item.resource_id?.slice(0, 8) ?? ""}</p></span>
              <span className="event-row__cat mono reveal">req {item.request_id.slice(0, 8)}</span>
              <StatusTag status={item.outcome} />
            </button>;
          }
          const item = record as ActivityRecord;
          return <button key={item.id} className={cn("event-row", inspector.current?.id === item.id && "event-row--selected")} onClick={() => openActivity(item)}>
            <span className="num">{formatTime(item.created_at)}</span>
            <span className="event-row__main"><strong>{item.title}</strong><p>{item.message}</p></span>
            <span className="event-row__cat reveal">{item.category}</span>
            <StatusTag status={item.severity} />
          </button>;
        })}
      </div>
    ) : <EmptyState title={search ? "Geen treffers" : "Geen gebeurtenissen"} description={search ? "Geen geladen regel bevat deze zoekterm." : "Nieuwe acties verschijnen hier automatisch."} />}
  </>;
}
