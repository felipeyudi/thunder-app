import type { ReactNode } from "react";
import { isOpen, labelOfKey, routeOfKey, shortStatus, statusClassOf, type Key, type Ref, type StatusClass } from "../lib/model";
import { previewOf, useStore } from "../state";
import { Md } from "./Md";

/** `full` mostra o status inteiro (cabeçalho da regra); nas listas vai o curto, com o inteiro no title. */
export function StatusTag({ status, cls, full }: { status: string; cls?: StatusClass; full?: boolean }) {
  if (!status) return null;
  const c = cls ?? statusClassOf(status);
  return <span className={`tag tag-${c}`} title={status}>{full ? status : shortStatus(status, c)}</span>;
}

const BK_CLASS: Record<string, string> = {
  rascunho: "proposta", escalado: "proposta", refinado: "proposta", backlog: "legado", priorizado: "validar", "em-andamento": "validar", "em-aceite": "validar", pausado: "substituida",
  concluido: "vigor", resolvido: "vigor", cancelado: "substituida", aberto: "validar", "em-investigacao": "validar", mitigado: "legado",
};
export const BkStatus = ({ status }: { status: string }) => <span className={`tag tag-${BK_CLASS[status] ?? "legado"}`}>{String(status).replace(/-/g, " ")}</span>;
export const DocStatus = ({ status }: { status: string }) => {
  const cls = /aplicada|decidid|em-vigor|em vigor/.test(status) ? "vigor" : /proposta|rascunho/.test(status) ? "proposta" : /aprovada/.test(status) ? "validar" : /rejeitada|substitu/.test(status) ? "substituida" : "legado";
  return status ? <span className={`tag tag-${cls}`}>{status}</span> : null;
};

export function Section({ title, count, children, hint }: { title: string; count?: number; children: ReactNode; hint?: string }) {
  return (
    <section className="side-section">
      <h3>{title}{count !== undefined && <span className="count">{count}</span>}</h3>
      {hint && <p className="hint">{hint}</p>}
      {children}
    </section>
  );
}

export function RefList({ refs, empty }: { refs: Ref[]; empty?: string }) {
  if (!refs.length) return empty ? <p className="none">{empty}</p> : null;
  return (
    <ul className="reflist">
      {refs.map((r) => (
        <li key={r.kind + r.id}>
          <a href={r.route}><span className="ref-id">{r.label}</span><span className="ref-title">{r.title}</span>{r.kind === "plano" && r.status && <span className="meta nowrap">{r.status} feitos</span>}</a>
        </li>
      ))}
    </ul>
  );
}

/** Lista de chaves citadas (PDR, ADR, Mandamento), com título e status de cada uma. */
export function KeyList({ keys, empty }: { keys: Key[]; empty?: string }) {
  const { model, backlog } = useStore();
  if (!keys.length) return empty ? <p className="none">{empty}</p> : null;
  return (
    <ul className="reflist">
      {keys.map((k) => {
        const p = previewOf(k, model, backlog);
        return (
          <li key={k}>
            <a href={routeOfKey(k)} className={p.missing ? "is-missing" : ""}>
              <span className="ref-id">{labelOfKey(k)}</span>
              <span className="ref-title">{p.title}</span>
              {p.status && k.startsWith("pdr:") && <StatusTag status={p.status} />}
              {p.status && /^(adr|rfc):/.test(k) && <DocStatus status={p.status} />}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function BacklogList({ items, empty }: { items: any[]; empty?: string }) {
  if (!items.length) return empty ? <p className="none">{empty}</p> : null;
  const sorted = [...items].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  return (
    <ul className="reflist bklist">
      {sorted.map((i) => (
        <li key={i.id} className={isOpen(i) ? "" : "is-closed"}>
          <a href={`#/bk/${i.id}`}>
            <span className="ref-id">{i.id}</span>
            <span className="ref-title">{i.title}</span>
            <BkStatus status={i.status} />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function BacklogGate({ children }: { children: ReactNode }) {
  const { backlog, backlogError } = useStore();
  if (backlog) return <>{children}</>;
  return <p className="none">{backlogError ? `Backlog indisponível: ${backlogError}.` : "Carregando o backlog…"}</p>;
}

const FIELDS: [string, string][] = [
  ["problem", "Problema"], ["indicator", "Indicador"], ["consequence", "Consequência"], ["expected_result", "Resultado esperado"], ["slice", "Slice"],
  ["scope", "Escopo"], ["out_of_scope", "Fora do escopo"], ["acceptance_criteria", "Critério de aceite"], ["description", "Descrição"],
  ["impact", "Impacto"], ["root_cause", "Causa raiz"], ["fix", "Correção"], ["objective_reason", "Por que este objetivo"], ["evidence", "Evidência"],
];

function Value({ v }: { v: unknown }) {
  if (typeof v === "string") return <Md src={v} />;
  if (Array.isArray(v)) return <ul className="prd-list">{v.map((x, i) => <li key={i}>{typeof x === "string" ? <Md src={x} inline /> : <code>{JSON.stringify(x)}</code>}</li>)}</ul>;
  return <pre className="prd-json">{JSON.stringify(v, null, 2)}</pre>;
}

/** O PRD: o item do backlog, nos campos que a esteira exige. */
export function Prd({ item, compact }: { item: any; compact?: boolean }) {
  const pessoa = (x: any) => (typeof x === "string" ? x : x?.person ?? "");
  const meta = [item.workstream_name, item.type ?? item.kind, item.module && `módulo ${item.module}`, item.owner && `dono ${pessoa(item.owner)}`, pessoa(item.requester ?? item.reporter) && `pedido por ${pessoa(item.requester ?? item.reporter)}`, item.due_date && `prazo ${item.due_date}`].filter(Boolean);
  const faltam = item.kind ? [] : FIELDS.slice(0, 4).concat([FIELDS[5]]).filter(([k]) => item[k] == null || (Array.isArray(item[k]) && !item[k].length)).map(([, l]) => l.toLowerCase());
  return (
    <article className={`prd${compact ? " prd-compact" : ""}`}>
      <header>
        <div className="prd-id"><a href={`#/bk/${item.id}`}>{item.id}</a><BkStatus status={item.status} /></div>
        <h2>{item.title}</h2>
        <p className="meta">{meta.join(", ")}</p>
      </header>
      {faltam.length > 0 && <p className="warn">O PRD ainda não tem: {faltam.join(", ")}.</p>}
      {FIELDS.filter(([k]) => item[k] != null && !(Array.isArray(item[k]) && !item[k].length)).map(([k, label]) => (
        <div className="prd-field" key={k}><h4>{label}</h4><Value v={item[k]} /></div>
      ))}
    </article>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h2>{title}</h2>{children}</div>;
