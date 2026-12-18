import { useMemo, useState } from "react";
import { Md } from "../components/Md";
import { BacklogGate, BacklogList, Empty, KeyList, RefList, Section, StatusTag } from "../components/ui";
import { isOpen, resolveModule, slugify, STATUS_LABEL, type Key, type Model, type Module, type Pdr, type Ref, type StatusClass } from "../lib/model";
import { useStore } from "../state";

const W = 1000, H = 620;

function layout(mods: Module[]) {
  const hub = mods.filter((m) => m.all), ring = mods.filter((m) => !m.all);
  const pos = new Map<string, { x: number; y: number }>();
  hub.forEach((m, i) => pos.set(m.slug, { x: W / 2 + (i - (hub.length - 1) / 2) * 190, y: H / 2 }));
  ring.forEach((m, i) => {
    const a = -Math.PI / 2 + (i / ring.length) * Math.PI * 2;
    pos.set(m.slug, { x: W / 2 + Math.cos(a) * 395, y: H / 2 + Math.sin(a) * 248 });
  });
  const edges = new Map<string, [string, string]>();
  for (const m of ring) for (const c of m.connected) {
    const o = resolveModule(mods, c);
    if (!o || o.all || o.slug === m.slug) continue;
    const k = [m.slug, o.slug].sort().join("|");
    edges.set(k, k.split("|") as [string, string]);
  }
  return { pos, edges: [...edges.values()], hub };
}

function Graph({ mods }: { mods: Module[] }) {
  const { pos, edges, hub } = useMemo(() => layout(mods), [mods]);
  const [hot, setHot] = useState("");
  const near = new Set<string>(hot ? [hot] : []);
  for (const [a, b] of edges) { if (a === hot) near.add(b); if (b === hot) near.add(a); }
  if (mods.find((m) => m.slug === hot)?.all) mods.forEach((m) => near.add(m.slug));
  return (
    <div className="graph" onMouseLeave={() => setHot("")}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        {hub.length > 0 && <ellipse cx={W / 2} cy={H / 2} rx={300} ry={175} className={`hubring${hub.some((h) => h.slug === hot) ? " on" : ""}`} />}
        {edges.map(([a, b]) => {
          const p = pos.get(a)!, q = pos.get(b)!;
          const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
          const cx = mx + (W / 2 - mx) * 0.3, cy = my + (H / 2 - my) * 0.3;
          const on = hot && (a === hot || b === hot);
          return <path key={a + b} d={`M${p.x},${p.y} Q${cx},${cy} ${q.x},${q.y}`} className={`edge${on ? " on" : hot ? " off" : ""}`} />;
        })}
      </svg>
      {mods.map((m) => {
        const p = pos.get(m.slug)!;
        return (
          <a key={m.slug} href={`#/mapa/${m.slug}`} className={`node node-${m.statusClass}${m.all ? " node-hub" : ""}${hot && !near.has(m.slug) ? " dim" : ""}${hot === m.slug ? " hot" : ""}`}
            style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }} onMouseEnter={() => setHot(m.slug)} onFocus={() => setHot(m.slug)}>
            <strong>{m.name}</strong>
            <span>{m.pdrs.length === 0 ? "sem regra escrita" : `${m.pdrs.length} ${m.pdrs.length === 1 ? "regra" : "regras"}`}, {m.components.length} {m.components.length === 1 ? "componente" : "componentes"}</span>
          </a>
        );
      })}
    </div>
  );
}


function Context({ model }: { model: Model }) {
  const map = model.map!;
  // O mapa lista quem está fora numa tabela só; a tela divide a lista em duas colunas, na ordem do arquivo.
  const meio = Math.ceil(map.actors.length / 2), pessoas = map.actors.slice(0, meio), sistemas = map.actors.slice(meio);
  const col = (xs: typeof pessoas) => xs.map((a) => <li key={a.name}><strong>{a.name}</strong><span>{a.role}</span></li>);
  return (
    <div className="context">
      <ul className="actors">{col(pessoas)}</ul>
      <a className="system" href="#/mapa?nivel=modulos">
        <strong>{map.title.replace(/^Mapa d[oa] /, "")}</strong>
        <span>{map.modules.length} módulos, {model.pdrs.size} regras de produto, {model.adrs.size} decisões técnicas</span>
        <em>Abrir os módulos</em>
      </a>
      <ul className="actors">{col(sistemas)}</ul>
    </div>
  );
}

export function MapView({ nivel }: { nivel: string }) {
  const { model } = useStore();
  if (!model?.map) return <Empty title="Esta pasta não tem mapa"><p>O Thunder procura <code>docs/map.md</code>. Abra outra pasta em File, Open Folder.</p></Empty>;
  const map = model.map, tab = nivel || "modulos";
  const totals = (["vigor", "validar", "proposta", "revista", "substituida", "legado", "sem"] as StatusClass[]).map((c) => [c, [...model.pdrs.values()].filter((p) => p.statusClass === c).length] as const).filter(([, n]) => n > 0);
  return (
    <div className="page page-wide">
      <header className="page-head">
        <h1>{map.title}</h1>
        <p className="meta">{[map.frontmatter.versao, map.frontmatter.status, map.frontmatter.data].filter(Boolean).join(", ")}</p>
        <nav className="tabs">
          {[["contexto", "Contexto"], ["modulos", "Módulos"], ["dependencias", "Dependências"]].map(([k, l]) => <a key={k} href={`#/mapa?nivel=${k}`} className={tab === k ? "on" : ""}>{l}</a>)}
        </nav>
      </header>
      {tab === "contexto" && <><Md src={map.contextIntro.split("\n\n")[0]} className="lead" /><Context model={model} /></>}
      {tab === "modulos" && (
        <>
          <Graph mods={map.modules} />
          <p className="legend">
            <span className="key key-declarado">declarado</span><span className="key key-pedido">pedido, ainda sem regra escrita</span><span className="key key-candidato">candidato, existe no código sem declaração</span>
            <span className="legend-tot">{model.pdrs.size} regras: {totals.map(([c, n]) => `${n} ${STATUS_LABEL[c].toLowerCase()}`).join(", ")}</span>
          </p>
          <table className="grid">
            <thead><tr><th>Módulo</th><th>Responsabilidade</th><th>Componentes</th><th>Regras</th></tr></thead>
            <tbody>
              {map.modules.map((m) => (
                <tr key={m.slug}>
                  <td><a href={`#/mapa/${m.slug}`}><strong>{m.name}</strong></a><br /><span className="meta"><Md src={m.status} inline /></span></td>
                  <td><Md src={m.responsibility} inline /></td>
                  <td>{m.components.map((c) => <Md key={c} src={c} inline className="comp-line" />)}</td>
                  <td className="num">{m.pdrs.length || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {map.notes && <Md src={map.notes} className="notes" />}
        </>
      )}
      {tab === "dependencias" && <div className="reader"><h2>Direção das dependências</h2><Md src={map.deps} /><h2>Quem alimenta quem</h2><Md src={map.flow} /></div>}
    </div>
  );
}

function groupByComponent(m: Module) {
  const rest = new Set(m.pdrs);
  const groups: { name: string; raw: string; pdrs: Pdr[]; inMap: boolean }[] = [];
  const bases = m.components.map((c) => slugify(c.split("(")[0]));
  // A regra declara um componente, ou dois ligados por "e" ("MSA e Termo do Vendor"). Nome inteiro tem prioridade.
  const donos = (p: Pdr) => { const s = slugify(p.component); if (!s) return []; if (bases.includes(s)) return [s]; return p.component.split(/\s+e\s+|,|;/).map(slugify).filter((x) => bases.includes(x)); };
  for (const c of m.components) {
    const base = slugify(c.split("(")[0]);
    const pdrs = m.pdrs.filter((p) => donos(p).includes(base));
    pdrs.forEach((p) => rest.delete(p));
    groups.push({ name: c.split("(")[0].trim(), raw: c, pdrs, inMap: true });
  }
  const extra = new Map<string, Pdr[]>();
  for (const p of rest) { const k = p.component || ""; if (!extra.has(k)) extra.set(k, []); extra.get(k)!.push(p); }
  for (const [k, pdrs] of extra) groups.push({ name: k || "Sem componente declarado", raw: "", pdrs, inMap: false });
  return groups;
}

const uniq = (rs: Ref[]) => [...new Map(rs.map((r) => [r.kind + r.id, r])).values()];

export function ModuleView({ slug }: { slug: string }) {
  const { model, backlog, config } = useStore();
  const m = model?.map?.modules.find((x) => x.slug === slug);
  const [porGrupo, setPorGrupo] = useState(false);
  if (!model || !m) return <Empty title="Módulo não encontrado nesta pasta" />;
  const keys: Key[] = m.pdrs.map((p) => `pdr:${p.n}`);
  const citers = uniq(keys.flatMap((k) => model.citedBy.get(k) ?? []));
  const adrs = citers.filter((r) => r.kind === "adr"), rfcs = citers.filter((r) => r.kind === "rfc"), planos = citers.filter((r) => r.kind === "plano");
  const porId = backlog ? [...new Map(keys.flatMap((k) => backlog.citing.get(k) ?? []).map((i) => [i.id, i])).values()] : [];
  const ids = new Set(porId.map((i) => i.id));
  const nomes = Object.entries(config?.module_alias ?? {}).filter(([, v]) => v === m.slug).map(([k]) => k);
  const porNome = backlog ? [...backlog.byId.values()].filter((i) => i.module && nomes.includes(i.module) && !ids.has(i.id) && isOpen(i)) : [];
  const vizinhos = m.all ? model.map!.modules.filter((x) => x !== m) : m.connected.map((c) => resolveModule(model.map!.modules, c)).filter((x): x is Module => !!x);
  const groups = groupByComponent(m);
  const secoes = [...new Set(m.pdrs.map((p) => p.group))];
  const linha = (p: Pdr) => (
    <li key={p.n}><a href={`#/pdr/${p.n}`}><span className="ref-id">{p.id}</span><span className={`ref-title${p.title ? "" : " is-excerpt"}`}>{p.title || p.excerpt}</span><StatusTag status={p.status} cls={p.statusClass} /></a></li>
  );
  return (
    <div className="split">
      <div className="page">
        <header className="page-head">
          <p className="crumb"><a href="#/mapa">Mapa</a> / módulo</p>
          <h1>{m.name}</h1>
          <p className="meta"><Md src={m.status} inline /></p>
          <Md src={m.responsibility} className="lead" />
        </header>
        <div className="row-head">
          <h2>Componentes e regras</h2>
          {m.pdrs.length > 0 && <div className="seg"><button className={!porGrupo ? "on" : ""} onClick={() => setPorGrupo(false)}>Por componente</button><button className={porGrupo ? "on" : ""} onClick={() => setPorGrupo(true)}>Na ordem do arquivo</button></div>}
        </div>
        {!porGrupo && (
          <div className="components">
            {groups.map((g) => (
              <section key={g.name + g.raw} className={`component${g.inMap ? "" : " component-loose"}`}>
                <h3>{g.inMap ? <Md src={g.raw} inline /> : g.name}<span className="count">{g.pdrs.length}</span></h3>
                {g.pdrs.length ? <ul className="reflist">{g.pdrs.map(linha)}</ul> : <p className="none">Nenhuma regra declara este componente.</p>}
              </section>
            ))}
          </div>
        )}
        {porGrupo && secoes.map((s) => <section key={s} className="component"><h3>{s || "Regras"}</h3><ul className="reflist">{m.pdrs.filter((p) => p.group === s).map(linha)}</ul></section>)}
        {m.intro && <><h2>O que o arquivo do módulo diz</h2><div className="reader"><Md src={m.intro} base={m.pdrPath.replace(/[^/]+$/, "")} /></div></>}
        {!m.pdrPath && <p className="none">O mapa não aponta para um arquivo de regras deste módulo.</p>}
      </div>
      <aside className="side">
        <h2>Confronto</h2>
        <Section title="Conectado a" count={vizinhos.length}>
          <ul className="reflist">{vizinhos.map((v) => <li key={v.slug}><a href={`#/mapa/${v.slug}`}><span className="ref-title">{v.name}</span><span className="meta">{v.pdrs.length} regras</span></a></li>)}</ul>
        </Section>
        <Section title="ADR que atendem regras deste módulo" count={adrs.length}><RefList refs={adrs} empty="Nenhuma ADR cita uma regra deste módulo." /></Section>
        <Section title="RFC que tocam o módulo" count={rfcs.length}><RefList refs={rfcs} empty="Nenhuma RFC cita uma regra deste módulo." /></Section>
        {planos.length > 0 && <Section title="Planos de branch" count={planos.length}><RefList refs={planos} /></Section>}
        <Section title="Backlog que cita uma regra daqui" count={backlog ? porId.length : undefined} hint="Casado pelo id da regra (PDR ou RN) no texto do item.">
          <BacklogGate><BacklogList items={porId} empty="Nenhum item do backlog cita uma regra deste módulo." /></BacklogGate>
        </Section>
        <Section title="Backlog aberto pelo nome do módulo" count={backlog ? porNome.length : undefined}
          hint={nomes.length ? `Equivalência de nomes, editável nas configurações: ${nomes.join(", ")}. É aproximação, não citação.` : "Nenhum módulo do backlog está ligado a este nas configurações."}>
          <BacklogGate><BacklogList items={porNome} /></BacklogGate>
        </Section>
        {m.cites.size > 0 && <Section title="Regras de outros módulos citadas"><KeyList keys={[...m.cites].filter((k) => k.startsWith("pdr:") && !keys.includes(k)).slice(0, 40)} /></Section>}
      </aside>
    </div>
  );
}
