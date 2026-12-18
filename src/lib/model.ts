/**
 * Lê os .md da esteira (docs/ do repositório) e monta o modelo: mapa C4, PDR por módulo, ADR, RFC,
 * mandamentos e planos de branch, mais o índice de citações nos dois sentidos.
 * Sem inferência: só o que está escrito nos arquivos, casado pelo id.
 */
import type { RawDoc } from "./bridge";

export type Kind = "pdr" | "adr" | "rfc" | "mand" | "plano" | "modulo" | "doc" | "bk";
/** Chave de citação: `pdr:107`, `adr:19`, `rfc:3`, `mand:4`, `bk:M-236`. */
export type Key = string;

export interface Actor { name: string; role: string }
export interface Module {
  slug: string; name: string; status: string; statusClass: "declarado" | "pedido" | "candidato";
  responsibility: string; components: string[]; pdrPath: string; connected: string[]; all: boolean;
  frontmatter: Record<string, string>; intro: string; pdrs: Pdr[]; cites: Set<Key>;
}
export interface Pdr {
  n: number; id: string; title: string; module: string; group: string; component: string;
  status: string; statusClass: StatusClass; body: string; cites: Set<Key>; path: string;
  /** começo do texto da regra, para listar regra antiga que não tem título */
  excerpt: string;
}
export type StatusClass = "vigor" | "validar" | "proposta" | "revista" | "substituida" | "legado" | "sem";
export interface Adr { n: number; id: string; title: string; status: string; date: string; body: string; attends: Set<Key>; cites: Set<Key>; path: string }
export interface Rfc { n: number; id: string; title: string; status: string; date: string; backlog: string[]; sections: { title: string; body: string }[]; body: string; cites: Set<Key>; path: string }
export interface Mand { n: number; title: string; body: string; cites: Set<Key> }
export interface Plano { path: string; branch: string; title: string; backlog: string[]; rfc: string; body: string; cites: Set<Key>; done: number; total: number }
export interface OtherDoc { path: string; title: string; body: string; frontmatter: Record<string, string> }
/** Quem cita uma chave. */
export interface Ref { kind: Kind; id: string; label: string; title: string; route: string; status?: string }

export interface Model {
  map: { title: string; frontmatter: Record<string, string>; actors: Actor[]; contextIntro: string; modules: Module[]; deps: string; flow: string; notes: string; path: string } | null;
  pdrs: Map<number, Pdr>; adrs: Map<number, Adr>; rfcs: Map<number, Rfc>; mands: Map<number, Mand>;
  mandDoc: { intro: string; frontmatter: Record<string, string> } | null;
  planos: Plano[]; others: OtherDoc[];
  /** chave citada -> quem cita */
  citedBy: Map<Key, Ref[]>;
  warnings: string[];
}

const CITE = /\b(?:PDR|RN)\s?(\d{1,4})\b|\bADR[\s-]?(\d{1,4})\b|\bRFC[\s-]?(\d{4})\b|\bMandamentos?\s+(\d{1,2})\b|\b((?:OP|[RMAGBI])-\d{1,4})\b/g;

export function keyOfMatch(m: RegExpExecArray | RegExpMatchArray): Key {
  if (m[1]) return `pdr:${+m[1]}`;
  if (m[2]) return `adr:${+m[2]}`;
  if (m[3]) return `rfc:${+m[3]}`;
  if (m[4]) return `mand:${+m[4]}`;
  return `bk:${m[5]}`;
}
export const citeRegex = () => new RegExp(CITE.source, "g");
export function citesOf(text: string): Set<Key> {
  const out = new Set<Key>();
  for (const m of text.matchAll(citeRegex())) out.add(keyOfMatch(m));
  return out;
}
export function routeOfKey(k: Key): string {
  const [kind, id] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
  return kind === "mand" ? `#/mandamentos/${id}` : `#/${kind}/${id}`;
}
export function labelOfKey(k: Key): string {
  const [kind, id] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
  if (kind === "pdr") return `PDR${id.padStart(2, "0")}`;
  if (kind === "adr") return `ADR ${id.padStart(4, "0")}`;
  if (kind === "rfc") return `RFC ${id.padStart(4, "0")}`;
  if (kind === "mand") return `Mandamento ${id}`;
  return id;
}

export function frontmatter(src: string): { fm: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (!m) return { fm: {}, body: src };
  const fm: Record<string, string> = {};
  for (const l of m[1].split("\n")) { const i = l.indexOf(":"); if (i > 0) fm[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  return { fm, body: src.slice(m[0].length) };
}

const h1 = (body: string) => /^# (.+)$/m.exec(body)?.[1].trim() ?? "";
const stripH1 = (body: string) => body.replace(/^# .+\n+/m, "");
export const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Parte um documento nas seções de nível `##`. O que vem antes da primeira fica em "". */
function sections(body: string): { title: string; body: string }[] {
  const out: { title: string; body: string }[] = [{ title: "", body: "" }];
  let fence = false;
  for (const l of body.split("\n")) {
    if (l.startsWith("```")) fence = !fence;
    const m = !fence && /^## (.+)$/.exec(l);
    if (m) out.push({ title: m[1].trim(), body: "" });
    else out[out.length - 1].body += l + "\n";
  }
  return out;
}

function tableRows(md: string): string[][] {
  return md.split("\n").filter((l) => l.trim().startsWith("|")).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()))
    .filter((r, i) => i > 0 && !r.every((c) => /^:?-+:?$/.test(c)));
}

export function statusClassOf(s: string): StatusClass {
  const t = s.toLowerCase();
  if (!t) return "sem";
  if (t.startsWith("em vigor")) return "vigor";
  if (t.startsWith("a validar")) return "validar";
  if (t.startsWith("proposta")) return "proposta";
  if (t.startsWith("revista")) return "revista";
  if (t.startsWith("substitu")) return "substituida";
  return "legado";
}
/** Status curto para lista: a classe conhecida, ou o primeiro trecho do status antigo. */
export const shortStatus = (status: string, cls: StatusClass) => (cls === "legado" ? status.split(/[(;,]/)[0].trim() : cls === "revista" ? status.split(/[(;,]/)[0].trim() : STATUS_LABEL[cls].toLowerCase());
export const STATUS_LABEL: Record<StatusClass, string> = {
  vigor: "Em vigor", validar: "A validar", proposta: "Proposta", revista: "Revista", substituida: "Substituída", legado: "Status da spec antiga", sem: "Sem status",
};

function parsePdrFile(doc: RawDoc, mod: Module, model: Model) {
  const { fm, body } = frontmatter(doc.content);
  mod.frontmatter = fm;
  const lines = stripH1(body).split("\n");
  let intro = "", group = "", h2 = "", cur: { head: string; lines: string[]; group: string } | null = null, sawRule = false, fence = false;
  const flush = () => {
    if (!cur) return;
    const m = /^PDR\s?(\d+)(?:\s*·\s*(.+))?$/.exec(cur.head)!;
    const text = cur.lines.join("\n").trim();
    const field = (k: string) => new RegExp(`^- ${k}:\\s*(.+(?:\\n  .+)*)`, "m").exec(text)?.[1].replace(/\n\s+/g, " ").trim() ?? "";
    const status = field("status");
    const comp = field("componente");
    const bodyMd = text.replace(/^- (?:status|componente):.*(?:\n  .+)*\n?/gm, "");
    const p: Pdr = {
      n: +m[1], id: `PDR${m[1]}`, title: m[2]?.trim() ?? "", module: mod.slug, group: cur.group,
      component: comp.includes("·") ? comp.slice(comp.indexOf("·") + 1).trim() : comp,
      status, statusClass: statusClassOf(status), body: bodyMd, cites: citesOf(cur.head + "\n" + text), path: doc.path,
      excerpt: (field("regra") || bodyMd.replace(/^[-*]\s+/gm, "").replace(/\s+/g, " ").trim()).replace(/[*`]/g, "").slice(0, 110).replace(/\s\S*$/, ""),
    };
    p.cites.delete(`pdr:${p.n}`);
    if (model.pdrs.has(p.n)) model.warnings.push(`${p.id} aparece em ${model.pdrs.get(p.n)!.path} e em ${doc.path}`);
    model.pdrs.set(p.n, p); mod.pdrs.push(p); cur = null;
  };
  for (const l of lines) {
    if (l.startsWith("```")) fence = !fence;
    const hh = !fence && /^(#{2,4}) (.+)$/.exec(l);
    if (hh) {
      const t = hh[2].trim();
      if (/^PDR\s?\d+/.test(t)) { flush(); cur = { head: t, lines: [], group: group || h2 }; sawRule = true; continue; }
      flush();
      if (hh[1] === "##") { h2 = t; group = ""; } else group = t;
      if (sawRule) continue;
    }
    if (cur) cur.lines.push(l); else if (!sawRule) intro += l + "\n";
    else intro += "";
  }
  flush();
  mod.intro = intro.trim();
  mod.cites = citesOf(intro);
}

function parseMap(doc: RawDoc, byPath: Map<string, RawDoc>, model: Model) {
  const { fm, body } = frontmatter(doc.content);
  const secs = sections(stripH1(body));
  const find = (re: RegExp) => secs.find((s) => re.test(s.title));
  const ctx = find(/contexto/i), mods = find(/m[oó]dulos/i), deps = find(/depend[eê]ncias/i), flow = find(/alimenta/i);
  const actors = ctx ? tableRows(ctx.body).map(([name, role]) => ({ name, role })) : [];
  const modules: Module[] = [];
  const base = doc.path.replace(/[^/]+$/, "");
  for (const r of mods ? tableRows(mods.body) : []) {
    if (r.length < 6) continue;
    const [name, status, responsibility, comps, rules, conn] = r;
    const link = /\]\(([^)]+)\)/.exec(rules)?.[1] ?? "";
    const pdrPath = link ? base + link : "";
    const st = status.toLowerCase();
    const m: Module = {
      slug: link ? link.replace(/\/pdr\.md$/, "") : slugify(name), name, status,
      statusClass: st.startsWith("declarado") ? "declarado" : st.startsWith("pedido") ? "pedido" : "candidato",
      responsibility, components: comps.split(";").map((c) => c.trim()).filter(Boolean), pdrPath,
      connected: conn.split(",").map((c) => c.trim()).filter(Boolean), all: /^todos$/i.test(conn.trim()),
      frontmatter: {}, intro: "", pdrs: [], cites: new Set(),
    };
    const pd = byPath.get(pdrPath);
    if (pd) parsePdrFile(pd, m, model); else if (pdrPath) model.warnings.push(`O mapa aponta para ${pdrPath}, que não existe nesta pasta`);
    modules.push(m);
  }
  const notes = mods ? mods.body.split("\n").filter((l) => !l.trim().startsWith("|")).join("\n").trim() : "";
  model.map = { title: h1(body), frontmatter: fm, actors, contextIntro: ctx ? ctx.body.split("\n").filter((l) => !l.trim().startsWith("|")).join("\n").trim() : "", modules, deps: deps?.body.trim() ?? "", flow: flow?.body.trim() ?? "", notes, path: doc.path };
}

/** Resolve o nome curto da coluna "Conectado a" ("Movimentação") para o módulo do mapa. */
export function resolveModule(modules: Module[], short: string): Module | undefined {
  const s = slugify(short.split("·")[0]);
  return modules.find((m) => slugify(m.name) === s) ?? modules.find((m) => slugify(m.name).startsWith(s)) ?? modules.find((m) => slugify(m.name).includes(s));
}

export function buildModel(raw: RawDoc[]): Model {
  const model: Model = { map: null, pdrs: new Map(), adrs: new Map(), rfcs: new Map(), mands: new Map(), mandDoc: null, planos: [], others: [], citedBy: new Map(), warnings: [] };
  const byPath = new Map(raw.map((d) => [d.path, d]));
  const mapDoc = byPath.get("docs/map.md") ?? byPath.get("docs/mapa.md");
  if (mapDoc) parseMap(mapDoc, byPath, model); else model.warnings.push("Esta pasta não tem docs/map.md");
  const used = new Set<string>([mapDoc?.path ?? "", ...(model.map?.modules.map((m) => m.pdrPath) ?? [])]);

  // PDR de módulo que ainda não está no mapa
  for (const d of raw) {
    if (used.has(d.path) || !/^docs\/[^/]+\/pdr\.md$/.test(d.path) || !model.map) continue;
    const slug = d.path.split("/")[1];
    const m: Module = { slug, name: h1(frontmatter(d.content).body) || slug, status: "fora do mapa", statusClass: "candidato", responsibility: "", components: [], pdrPath: d.path, connected: [], all: false, frontmatter: {}, intro: "", pdrs: [], cites: new Set() };
    parsePdrFile(d, m, model); model.map.modules.push(m); used.add(d.path);
    model.warnings.push(`${d.path} existe, mas o módulo não está na tabela do mapa`);
  }

  for (const d of raw) {
    if (used.has(d.path)) continue;
    const { fm, body } = frontmatter(d.content);
    const title = h1(body), rest = stripH1(body);
    let m: RegExpExecArray | null;
    if ((m = /^docs\/adr\/(\d{4})-/.exec(d.path))) {
      const attends = new Set<Key>();
      for (const a of rest.matchAll(/^- Atende:\s*(.+)$/gm)) for (const k of citesOf(a[1])) attends.add(k);
      const a: Adr = { n: +m[1], id: `ADR ${m[1]}`, title: title.replace(/^ADR\s?\d+\s*·\s*/, ""), status: fm.status ?? "", date: fm.data ?? "", body: rest, attends, cites: citesOf(body), path: d.path };
      a.cites.delete(`adr:${a.n}`); model.adrs.set(a.n, a);
    } else if ((m = /^docs\/rfc\/(\d{4})-/.exec(d.path))) {
      const r: Rfc = { n: +m[1], id: `RFC ${m[1]}`, title: title.replace(/^RFC\s?\d+\s*·\s*/, ""), status: fm.status ?? "", date: fm.data ?? "", backlog: [...citesOf(fm.backlog ?? "")].filter((k) => k.startsWith("bk:")).map((k) => k.slice(3)), sections: sections(rest).filter((s) => s.title || s.body.trim()), body: rest, cites: citesOf(body + "\n" + (fm.backlog ?? "")), path: d.path };
      r.cites.delete(`rfc:${r.n}`); model.rfcs.set(r.n, r);
    } else if (/^docs\/(commandments|mandamentos)\.md$/.test(d.path)) {
      const parts = rest.split(/^(?=\*\*Mandamento \d+:)/m);
      model.mandDoc = { intro: parts[0].trim(), frontmatter: fm };
      for (const p of parts.slice(1)) {
        const mm = /^\*\*Mandamento (\d+):\s*([\s\S]+?)\*\*\s*/.exec(p);
        if (!mm) continue;
        const md: Mand = { n: +mm[1], title: mm[2].replace(/\.$/, "").trim(), body: p.slice(mm[0].length).trim(), cites: citesOf(p) };
        md.cites.delete(`mand:${md.n}`); model.mands.set(md.n, md);
      }
    } else if (d.path.startsWith("docs/tasks/")) {
      const branch = d.path.replace(/^docs\/tasks\//, "").replace(/\.md$/, "");
      const line = (k: string) => new RegExp(`^- ${k}:\\s*(.+)$`, "m").exec(rest)?.[1] ?? "";
      // A linha "- RFC: 0002 (aplicada)" liga o plano à RFC, mesmo sem o texto "RFC 0002" junto.
      const cites = citesOf(body);
      for (const n of /^\d{4}(?:\s*(?:,|e)\s*\d{4})*/.exec(line("RFC").trim())?.[0].match(/\d{4}/g) ?? []) cites.add(`rfc:${+n}`);
      model.planos.push({ path: d.path, branch, title: title.includes("·") ? title.slice(title.indexOf("·") + 1).trim() : title, backlog: [...citesOf(line("Backlog"))].filter((k) => k.startsWith("bk:")).map((k) => k.slice(3)), rfc: line("RFC"), body: rest, cites, done: (rest.match(/^\s*- \[[xX]\]/gm) ?? []).length, total: (rest.match(/^\s*- \[[ xX~/-]\]/gm) ?? []).length });
    } else model.others.push({ path: d.path, title: title || d.path, body: rest, frontmatter: fm });
  }
  model.planos.sort((a, b) => a.branch.localeCompare(b.branch));

  const add = (cites: Set<Key>, ref: Ref) => { for (const k of cites) { if (!model.citedBy.has(k)) model.citedBy.set(k, []); model.citedBy.get(k)!.push(ref); } };
  for (const p of model.pdrs.values()) add(p.cites, { kind: "pdr", id: String(p.n), label: p.id, title: p.title || p.excerpt, route: `#/pdr/${p.n}`, status: p.status });
  for (const a of model.adrs.values()) add(a.cites, { kind: "adr", id: String(a.n), label: a.id, title: a.title, route: `#/adr/${a.n}`, status: a.status });
  for (const r of model.rfcs.values()) add(r.cites, { kind: "rfc", id: String(r.n), label: r.id, title: r.title, route: `#/rfc/${r.n}`, status: r.status });
  for (const m of model.mands.values()) add(m.cites, { kind: "mand", id: String(m.n), label: `Mandamento ${m.n}`, title: m.title, route: `#/mandamentos/${m.n}` });
  for (const p of model.planos) add(p.cites, { kind: "plano", id: p.branch, label: p.branch, title: p.title, route: `#/planos/${encodeURIComponent(p.branch)}`, status: p.total ? `${p.done} de ${p.total}` : undefined });
  return model;
}

/** Texto de um item do backlog onde se procuram citações. */
export function backlogText(i: any): string {
  const parts: string[] = [];
  const walk = (v: unknown, k?: string) => {
    if (k === "history" || k === "revision") return;
    if (typeof v === "string") parts.push(v);
    else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === "object") for (const [kk, vv] of Object.entries(v)) walk(vv, kk);
  };
  walk({ ...i, id: undefined });
  return parts.join("\n");
}

export interface BacklogIndex { byId: Map<string, any>; citing: Map<Key, any[]>; web: string }
export function buildBacklogIndex(data: { work_items: any[]; tickets: any[]; web: string }): BacklogIndex {
  const byId = new Map<string, any>(), citing = new Map<Key, any[]>();
  for (const i of [...data.work_items, ...data.tickets]) {
    byId.set(i.id, i);
    for (const k of citesOf(backlogText(i))) { if (k === `bk:${i.id}`) continue; if (!citing.has(k)) citing.set(k, []); citing.get(k)!.push(i); }
  }
  return { byId, citing, web: data.web };
}
export const isOpen = (i: any) => !["concluido", "cancelado", "resolvido"].includes(i.status);
