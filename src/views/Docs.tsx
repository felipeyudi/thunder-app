import { useEffect, useMemo, useState } from "react";
import { Md } from "../components/Md";
import { BacklogGate, BacklogList, DocStatus, Empty, KeyList, Prd, RefList, Section, StatusTag } from "../components/ui";
import { backlogText, citesOf, STATUS_LABEL, type Key, type Pdr, type Ref, type StatusClass } from "../lib/model";
import { go, useStore } from "../state";

const byKind = (refs: Ref[] | undefined, kind: string) => (refs ?? []).filter((r) => r.kind === kind);
const sortKeys = (ks: Iterable<Key>) => [...ks].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
const only = (ks: Iterable<Key>, prefix: string) => sortKeys(ks).filter((k) => k.startsWith(prefix));

/* ───────────── PDR ───────────── */

export function PdrIndex({ query }: { query: URLSearchParams }) {
  const { model } = useStore();
  const [text, setText] = useState("");
  const mod = query.get("m") ?? "", st = query.get("s") ?? "";
  const all = useMemo(() => (model ? [...model.pdrs.values()].sort((a, b) => a.n - b.n) : []), [model]);
  if (!model) return null;
  const mods = model.map?.modules.filter((m) => m.pdrs.length) ?? [];
  const t = text.trim().toLowerCase();
  const rows = all.filter((p) => (!mod || p.module === mod) && (!st || p.statusClass === st) && (!t || (p.id + " " + p.title + " " + p.body + " " + p.component).toLowerCase().includes(t)));
  const set = (k: string, v: string) => { const q = new URLSearchParams(query); if (v) q.set(k, v); else q.delete(k); go(`#/pdr?${q}`); };
  const counts = (c: StatusClass) => all.filter((p) => (!mod || p.module === mod) && p.statusClass === c).length;
  const nomeMod = (slug: string) => model.map?.modules.find((m) => m.slug === slug)?.name ?? slug;
  return (
    <div className="page page-wide">
      <header className="page-head">
        <h1>Regras de produto</h1>
        <p className="lead">PDR é a definição do produto: o que o sistema faz, quando e com quais limites. Cada regra tem um dono só, o arquivo do módulo.</p>
        <div className="filters">
          <input type="search" placeholder="Filtrar por id, título ou texto da regra" value={text} onChange={(e) => setText(e.target.value)} />
          <select value={mod} onChange={(e) => set("m", e.target.value)} aria-label="Módulo">
            <option value="">Todos os módulos</option>
            {mods.map((m) => <option key={m.slug} value={m.slug}>{m.name} ({m.pdrs.length})</option>)}
          </select>
          <div className="seg">
            <button className={!st ? "on" : ""} onClick={() => set("s", "")}>Todas</button>
            {(["vigor", "validar", "proposta", "revista", "substituida", "legado"] as StatusClass[]).filter((c) => counts(c)).map((c) => <button key={c} className={st === c ? "on" : ""} onClick={() => set("s", c)}>{STATUS_LABEL[c]} {counts(c)}</button>)}
          </div>
        </div>
      </header>
      <table className="grid grid-rows">
        <thead><tr><th>Regra</th><th>O que diz</th><th>Módulo e componente</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.n} onClick={() => go(`#/pdr/${p.n}`)}>
              <td><a href={`#/pdr/${p.n}`} className="ref-id">{p.id}</a></td>
              <td>{p.title || <span className="is-excerpt">{p.excerpt}</span>}</td>
              <td><span>{nomeMod(p.module)}</span>{p.component && <span className="meta"> / {p.component}</span>}</td>
              <td><StatusTag status={p.status} cls={p.statusClass} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="none">Nenhuma regra com esse filtro.</p>}
    </div>
  );
}

/** Mostra os rótulos do bloco (regra, fonte, depende de) como campos, e o resto como texto. */
const realcaCampos = (body: string) => body.replace(/^- (regra|fonte|depende de|natureza|fonte do spot|texto de [^:]+):/gm, "- **$1:**");

export function PdrView({ n }: { n: number }) {
  const { model, backlog } = useStore();
  const p = model?.pdrs.get(n);
  if (!model) return null;
  if (!p) return <Empty title={`PDR${n} não existe nesta pasta`}><p>A regra pode estar em outra branch ou worktree: abra essa pasta. Ou veja <a href="#/pdr">todas as regras</a>.</p></Empty>;
  const k: Key = `pdr:${n}`;
  const m = model.map?.modules.find((x) => x.slug === p.module);
  const irmas = m?.pdrs ?? [];
  const i = irmas.indexOf(p), prev: Pdr | undefined = irmas[i - 1], next: Pdr | undefined = irmas[i + 1];
  const refs = model.citedBy.get(k) ?? [];
  const atendem = [...model.adrs.values()].filter((a) => a.attends.has(k)).map((a) => a.n);
  const adrs = byKind(refs, "adr");
  return (
    <div className="split">
      <div className="page">
        <header className="page-head">
          <p className="crumb"><a href="#/pdr">Regras</a> / <a href={`#/mapa/${p.module}`}>{m?.name ?? p.module}</a>{p.component && <> / {p.component}</>}</p>
          <h1><span className="doc-id">{p.id}</span>{p.title}</h1>
          <p className="meta-row"><StatusTag status={p.status} cls={p.statusClass} full />{p.group && <span className="meta">seção {p.group}</span>}</p>
        </header>
        <div className="reader"><Md src={realcaCampos(p.body)} self={k} base={p.path.replace(/[^/]+$/, "")} /></div>
        <nav className="prevnext">
          {prev ? <a href={`#/pdr/${prev.n}`}><span className="meta">Anterior no módulo</span><strong>{prev.id}</strong> {prev.title || prev.excerpt}</a> : <span />}
          {next ? <a href={`#/pdr/${next.n}`} className="next"><span className="meta">Próxima no módulo</span><strong>{next.id}</strong> {next.title || next.excerpt}</a> : <span />}
        </nav>
      </div>
      <aside className="side">
        <h2>Confronto</h2>
        <Section title="Decisões técnicas que citam esta regra" count={adrs.length} hint="A PDR não aponta para a ADR; é a ADR que diz o que atende.">
          <ul className="reflist">{adrs.map((r) => <li key={r.id}><a href={r.route}><span className="ref-id">{r.label}</span><span className="ref-title">{r.title}</span>{atendem.includes(+r.id) && <span className="tag tag-vigor">atende</span>}</a></li>)}</ul>
          {!adrs.length && <p className="none">Nenhuma ADR cita esta regra.</p>}
        </Section>
        <Section title="RFC" count={byKind(refs, "rfc").length}><RefList refs={byKind(refs, "rfc")} empty="Nenhuma RFC cita esta regra." /></Section>
        <Section title="Regras que citam esta" count={byKind(refs, "pdr").length}><RefList refs={byKind(refs, "pdr")} /></Section>
        <Section title="Esta regra cita"><KeyList keys={[...only(p.cites, "mand:"), ...only(p.cites, "pdr:")]} empty="Não cita outra regra nem mandamento." /></Section>
        {byKind(refs, "mand").length > 0 && <Section title="Mandamentos que a citam"><RefList refs={byKind(refs, "mand")} /></Section>}
        {byKind(refs, "plano").length > 0 && <Section title="Planos de branch" count={byKind(refs, "plano").length}><RefList refs={byKind(refs, "plano")} /></Section>}
        <Section title="Backlog" count={backlog ? (backlog.citing.get(k) ?? []).length : undefined} hint={`Itens que citam ${p.id} ou RN${n} no texto.`}>
          <BacklogGate><BacklogList items={backlog?.citing.get(k) ?? []} empty="Nenhum item do backlog cita esta regra." /></BacklogGate>
        </Section>
      </aside>
    </div>
  );
}

/* ───────────── ADR ───────────── */

export function AdrIndex() {
  const { model } = useStore();
  if (!model) return null;
  const rows = [...model.adrs.values()].sort((a, b) => b.n - a.n);
  return (
    <div className="page page-wide">
      <header className="page-head"><h1>Decisões técnicas</h1><p className="lead">ADR registra qual tecnologia, componente ou forma de construir, e por quê. Regra de negócio não mora aqui: a ADR só diz quais PDR atende.</p></header>
      <table className="grid grid-rows">
        <thead><tr><th>ADR</th><th>Decisão</th><th>Atende</th><th>Data</th><th>Status</th></tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.n} onClick={() => go(`#/adr/${a.n}`)}>
            <td><a href={`#/adr/${a.n}`} className="ref-id">{a.id}</a></td><td>{a.title}</td>
            <td className="meta">{a.attends.size ? `${only(a.attends, "pdr:").length} regras${only(a.attends, "mand:").length ? `, ${only(a.attends, "mand:").length} mandamento` : ""}` : "não declara"}</td>
            <td className="meta nowrap">{a.date}</td><td><DocStatus status={a.status} /></td>
          </tr>))}
        </tbody>
      </table>
      {!rows.length && <p className="none">Esta pasta não tem ADR em docs/adr.</p>}
    </div>
  );
}

export function AdrView({ n }: { n: number }) {
  const { model, backlog } = useStore();
  const a = model?.adrs.get(n);
  if (!model) return null;
  if (!a) return <Empty title={`ADR ${String(n).padStart(4, "0")} não existe nesta pasta`}><p>Veja <a href="#/adr">todas as decisões</a> ou abra outra pasta.</p></Empty>;
  const k: Key = `adr:${n}`, refs = model.citedBy.get(k) ?? [];
  const outras = only(a.cites, "pdr:").filter((x) => !a.attends.has(x));
  return (
    <div className="split">
      <div className="page">
        <header className="page-head">
          <p className="crumb"><a href="#/adr">Decisões técnicas</a></p>
          <h1><span className="doc-id">{a.id}</span>{a.title}</h1>
          <p className="meta-row"><DocStatus status={a.status} /><span className="meta">{a.date}</span></p>
        </header>
        <div className="reader"><Md src={a.body} self={k} base="docs/adr/" /></div>
      </div>
      <aside className="side">
        <h2>Confronto</h2>
        <Section title="Atende" count={a.attends.size} hint="O que a ADR declara na linha Atende."><KeyList keys={sortKeys(a.attends)} empty="Esta ADR não declara o que atende." /></Section>
        {outras.length > 0 && <Section title="Outras regras citadas no texto" count={outras.length}><KeyList keys={outras} /></Section>}
        <Section title="Depende de outras ADR"><KeyList keys={only(a.cites, "adr:")} empty="Não cita outra ADR." /></Section>
        <Section title="Quem cita esta ADR" count={refs.length}><RefList refs={refs} empty="Nenhum documento cita esta ADR." /></Section>
        <Section title="Backlog" count={backlog ? new Set([...(backlog.citing.get(k) ?? []).map((i) => i.id), ...only(a.cites, "bk:")]).size : undefined}>
          <BacklogGate>
            <BacklogList items={[...new Map([...(backlog?.citing.get(k) ?? []), ...only(a.cites, "bk:").map((b) => backlog?.byId.get(b.slice(3))).filter(Boolean)].map((i) => [i.id, i])).values()]} empty="A ADR não cita item do backlog, e nenhum item cita a ADR." />
          </BacklogGate>
        </Section>
      </aside>
    </div>
  );
}

/* ───────────── RFC ───────────── */

export function RfcIndex() {
  const { model, backlog } = useStore();
  if (!model) return null;
  const rows = [...model.rfcs.values()].sort((a, b) => b.n - a.n);
  return (
    <div className="page page-wide">
      <header className="page-head"><h1>Propostas de mudança</h1><p className="lead">A RFC é como uma demanda vira decisão. Ela propõe e não é fonte: aplicada, o texto vai para a PDR, a ADR ou o mapa, e a RFC fica como o histórico do porquê.</p></header>
      <table className="grid grid-rows">
        <thead><tr><th>RFC</th><th>Proposta</th><th>PRD no backlog</th><th>Data</th><th>Status</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.n} onClick={() => go(`#/rfc/${r.n}`)}>
            <td><a href={`#/rfc/${r.n}`} className="ref-id">{r.id}</a></td><td>{r.title}</td>
            <td>{r.backlog.map((b) => <span key={b} className="bk-inline"><span className="ref-id">{b}</span> <span className="meta">{backlog?.byId.get(b)?.status?.replace(/-/g, " ") ?? ""}</span></span>)}{!r.backlog.length && <span className="warn-inline">sem PRD</span>}</td>
            <td className="meta nowrap">{r.date}</td><td><DocStatus status={r.status} /></td>
          </tr>))}
        </tbody>
      </table>
      {!rows.length && <p className="none">Esta pasta não tem RFC em docs/rfc. RFC em proposta costuma estar no worktree da entrega: abra essa pasta.</p>}
    </div>
  );
}

export function RfcView({ n }: { n: number }) {
  const { model, backlog } = useStore();
  const r = model?.rfcs.get(n);
  const [aba, setAba] = useState("prd");
  useEffect(() => setAba("prd"), [n]);
  if (!model) return null;
  if (!r) return <Empty title={`RFC ${String(n).padStart(4, "0")} não existe nesta pasta`}><p>RFC em proposta costuma estar no worktree da entrega: abra essa pasta. Ou veja <a href="#/rfc">todas as propostas</a>.</p></Empty>;
  const k: Key = `rfc:${n}`, refs = model.citedBy.get(k) ?? [];
  const prds = r.backlog.map((b) => ({ id: b, item: backlog?.byId.get(b) }));
  const daRfc = new Set([...r.cites].filter((x) => /^(pdr|mand):/.test(x)));
  const doPrd = new Set(prds.flatMap((p) => (p.item ? [...citesOf(backlogText(p.item))].filter((x) => /^(pdr|mand):/.test(x)) : [])));
  const nosDois = sortKeys([...daRfc].filter((x) => doPrd.has(x))), soRfc = sortKeys([...daRfc].filter((x) => !doPrd.has(x))), soPrd = sortKeys([...doPrd].filter((x) => !daRfc.has(x)));
  const anchor = (t: string) => "s-" + t.toLowerCase().replace(/[^a-z0-9à-ú]+/gi, "-");
  return (
    <div className="split split-rfc">
      <div className="page">
        <header className="page-head">
          <p className="crumb"><a href="#/rfc">Propostas de mudança</a></p>
          <h1><span className="doc-id">{r.id}</span>{r.title}</h1>
          <p className="meta-row"><DocStatus status={r.status} /><span className="meta">{r.date}</span></p>
          {byKind(refs, "plano").length > 0
            ? <p className="plan-line">Plano da branch: {byKind(refs, "plano").map((x) => <a key={x.id} href={x.route}>{x.label}{x.status ? ` (${x.status} feitos)` : ""}</a>)}</p>
            : <p className="plan-line meta">Nenhum plano em docs/tasks aponta para esta RFC.</p>}
          <nav className="outline">{r.sections.filter((s) => s.title).map((s) => <a key={s.title} href={`#/rfc/${n}`} onClick={(e) => { e.preventDefault(); document.getElementById(anchor(s.title))?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{s.title}</a>)}</nav>
        </header>
        <div className="reader rfc-body">
          {r.sections.map((s, i) => (
            <section key={i} id={s.title ? anchor(s.title) : undefined} className={/^decis/i.test(s.title) ? "rfc-decision" : ""}>
              {s.title && <h2>{s.title}</h2>}
              {s.body.trim() ? <Md src={s.body} self={k} base="docs/rfc/" /> : <p className="none">Seção vazia.</p>}
            </section>
          ))}
        </div>
      </div>
      <aside className="side side-wide">
        <nav className="tabs tabs-side">
          <button className={aba === "prd" ? "on" : ""} onClick={() => setAba("prd")}>O pedido (PRD)</button>
          <button className={aba === "regras" ? "on" : ""} onClick={() => setAba("regras")}>Regras tocadas</button>
          <button className={aba === "cita" ? "on" : ""} onClick={() => setAba("cita")}>Quem cita</button>
        </nav>
        {aba === "prd" && (
          <BacklogGate>
            {!prds.length && <p className="warn">Esta RFC não declara o PRD: falta a linha <code>backlog:</code> no cabeçalho.</p>}
            {prds.map((p) => p.item ? <Prd key={p.id} item={p.item} compact /> : <p key={p.id} className="warn">{p.id} está no cabeçalho da RFC e não existe no backlog.</p>)}
          </BacklogGate>
        )}
        {aba === "regras" && (
          <>
            <Section title="Citadas na RFC e no PRD" count={nosDois.length}><KeyList keys={nosDois} empty="Nenhuma regra aparece nos dois." /></Section>
            <Section title="Só na RFC" count={soRfc.length} hint="A proposta toca; o pedido não mencionava."><KeyList keys={soRfc} empty="Nada." /></Section>
            <Section title="Só no PRD" count={soPrd.length} hint="O pedido menciona; a RFC não trata."><KeyList keys={soPrd} empty="Nada." /></Section>
            <Section title="ADR citadas"><KeyList keys={only(r.cites, "adr:")} empty="A RFC não cita ADR." /></Section>
          </>
        )}
        {aba === "cita" && (
          <>
            <Section title="Regras que têm esta RFC como fonte" count={byKind(refs, "pdr").length}><RefList refs={byKind(refs, "pdr")} empty="Nenhuma PDR cita esta RFC." /></Section>
            <Section title="ADR" count={byKind(refs, "adr").length}><RefList refs={byKind(refs, "adr")} empty="Nenhuma ADR cita esta RFC." /></Section>
            <Section title="Planos de branch" count={byKind(refs, "plano").length}><RefList refs={byKind(refs, "plano")} empty="Nenhum plano de branch aponta para esta RFC." /></Section>
            <Section title="Outras RFC"><RefList refs={byKind(refs, "rfc")} empty="Nenhuma." /></Section>
            <Section title="Outros itens do backlog que citam a RFC"><BacklogGate><BacklogList items={(backlog?.citing.get(k) ?? [])} empty="Nenhum." /></BacklogGate></Section>
          </>
        )}
      </aside>
    </div>
  );
}

/* ───────────── Mandamentos, planos, outros, backlog ───────────── */

export function MandView({ n }: { n: number }) {
  const { model } = useStore();
  useEffect(() => { if (n) document.getElementById(`mand-${n}`)?.scrollIntoView({ block: "start" }); }, [n, model]);
  if (!model) return null;
  const ms = [...model.mands.values()].sort((a, b) => a.n - b.n);
  if (!ms.length) return <Empty title="Esta pasta não tem mandamentos"><p>O Thunder procura <code>docs/commandments.md</code>.</p></Empty>;
  return (
    <div className="page">
      <header className="page-head"><h1>Mandamentos</h1><p className="lead">Valem acima de todas as regras, de todos os módulos. Regra que contrariar um mandamento está errada até ser revista.</p></header>
      {ms.map((m) => {
        const refs = model.citedBy.get(`mand:${m.n}`) ?? [];
        return (
          <section key={m.n} id={`mand-${m.n}`} className={`mand${n === m.n ? " mand-on" : ""}`}>
            <h2><span className="mand-n">{m.n}</span><span className="mand-t">{m.title}</span></h2>
            <div className="reader"><Md src={m.body} self={`mand:${m.n}`} /></div>
            <details><summary>{refs.length} documentos citam este mandamento</summary><RefList refs={refs} /></details>
          </section>
        );
      })}
    </div>
  );
}

export function PlanosView({ id }: { id: string }) {
  const { model, backlog } = useStore();
  if (!model) return null;
  const p = model.planos.find((x) => x.branch === id);
  if (!id || !p) {
    return (
      <div className="page page-wide">
        <header className="page-head"><h1>Planos de branch</h1><p className="lead">Os arquivos de <code>docs/tasks/</code>: plano, design e ações de cada entrega. O plano consome PDR, ADR e mapa pelo id e nunca decide regra.</p></header>
        <table className="grid grid-rows">
          <thead><tr><th>Branch</th><th>Entrega</th><th>Checklist</th><th>Backlog</th><th>RFC</th></tr></thead>
          <tbody>{model.planos.map((x) => (
            <tr key={x.path} onClick={() => go(`#/planos/${encodeURIComponent(x.branch)}`)}>
              <td><a href={`#/planos/${encodeURIComponent(x.branch)}`} className="ref-id">{x.branch}</a></td><td>{x.title}</td><td className="nowrap">{x.total ? <span className={`tag tag-${x.done === x.total ? "vigor" : "validar"}`}>{x.done} de {x.total}</span> : <span className="meta">sem checklist</span>}</td><td className="meta nowrap">{x.backlog.join(", ")}</td><td className="meta rfc-cell">{x.rfc}</td>
            </tr>))}
          </tbody>
        </table>
        {!model.planos.length && <p className="none">Esta pasta não tem plano em docs/tasks.</p>}
      </div>
    );
  }
  return (
    <div className="split">
      <div className="page">
        <header className="page-head"><p className="crumb"><a href="#/planos">Planos de branch</a> / {p.path}</p><h1><span className="doc-id">{p.branch}</span>{p.title}</h1>{p.total > 0 && <p className="meta-row"><span className={`tag tag-${p.done === p.total ? "vigor" : "validar"}`}>{p.done} de {p.total} feitos</span></p>}</header>
        <div className="reader"><Md src={p.body} base={p.path.replace(/[^/]+$/, "")} /></div>
      </div>
      <aside className="side">
        <h2>Confronto</h2>
        <Section title="Backlog"><BacklogGate><BacklogList items={only(p.cites, "bk:").map((b) => backlog?.byId.get(b.slice(3))).filter(Boolean)} empty="O plano não cita item do backlog." /></BacklogGate></Section>
        <Section title="RFC"><KeyList keys={only(p.cites, "rfc:")} empty="O plano não aponta para RFC." /></Section>
        <Section title="Regras consumidas" count={only(p.cites, "pdr:").length}><KeyList keys={[...only(p.cites, "mand:"), ...only(p.cites, "pdr:")]} empty="Nenhuma." /></Section>
        <Section title="ADR"><KeyList keys={only(p.cites, "adr:")} empty="Nenhuma." /></Section>
      </aside>
    </div>
  );
}

export function OtherView({ path }: { path: string }) {
  const { model } = useStore();
  if (!model) return null;
  const d = model.others.find((x) => x.path === path);
  if (!path || !d) {
    return (
      <div className="page">
        <header className="page-head"><h1>Modelos e outros documentos</h1><p className="lead">O que está em docs/ e não é mapa, PDR, ADR, RFC, mandamento nem plano.</p></header>
        <ul className="reflist">{model.others.map((x) => <li key={x.path}><a href={`#/doc/${encodeURIComponent(x.path)}`}><span className="ref-title">{x.title}</span><span className="meta">{x.path}</span></a></li>)}</ul>
      </div>
    );
  }
  return <div className="page"><header className="page-head"><p className="crumb"><a href="#/doc">Outros documentos</a> / {d.path}</p><h1>{d.title}</h1></header><div className="reader"><Md src={d.body} base={d.path.replace(/[^/]+$/, "")} /></div></div>;
}

export function BacklogView({ id }: { id: string }) {
  const { model, backlog, backlogError } = useStore();
  if (!backlog) return <Empty title={backlogError ? "Backlog fora do ar" : "Carregando o backlog"}>{backlogError && <p>{backlogError}</p>}</Empty>;
  const item = backlog.byId.get(id);
  if (!item) return <Empty title={`${id} não existe no backlog`}><p>O id aparece num documento, mas a API do backlog não devolve esse item.</p></Empty>;
  const refs = model?.citedBy.get(`bk:${id}`) ?? [];
  const cites = citesOf(backlogText(item));
  const outros = [...new Map([...(backlog.citing.get(`bk:${id}`) ?? []), ...only(cites, "bk:").map((b) => backlog.byId.get(b.slice(3))).filter(Boolean)].filter((i) => i.id !== id).map((i) => [i.id, i])).values()];
  return (
    <div className="split">
      <div className="page"><header className="page-head"><p className="crumb">Backlog / {item.kind ? "ticket" : "PRD"}</p></header><Prd item={item} /></div>
      <aside className="side">
        <h2>Confronto</h2>
        <Section title="RFC deste pedido" count={byKind(refs, "rfc").length}><RefList refs={byKind(refs, "rfc")} empty="Nenhuma RFC aponta para este item." /></Section>
        <Section title="Planos de branch" count={byKind(refs, "plano").length}><RefList refs={byKind(refs, "plano")} empty="Nenhum plano em docs/tasks cita este item." /></Section>
        <Section title="Regras e mandamentos que o item cita"><KeyList keys={[...only(cites, "mand:"), ...only(cites, "pdr:")]} empty="O item não cita regra pelo id." /></Section>
        <Section title="Regras e decisões que citam o item" count={refs.filter((r) => r.kind !== "rfc" && r.kind !== "plano").length}><RefList refs={refs.filter((r) => r.kind !== "rfc" && r.kind !== "plano")} empty="Nenhuma." /></Section>
        <Section title="Itens relacionados" count={outros.length}><BacklogList items={outros} empty="Nenhum." /></Section>
      </aside>
    </div>
  );
}
