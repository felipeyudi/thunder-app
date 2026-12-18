import { useEffect, useMemo, useRef, useState } from "react";
import { inApp, onMenu, type Config } from "./lib/bridge";
import { isOpen, type Key } from "./lib/model";
import { go, previewOf, useRoute, useStore, type Preview } from "./state";
import { AdrIndex, AdrView, BacklogView, MandView, OtherView, PdrIndex, PdrView, PlanosView, RfcIndex, RfcView } from "./views/Docs";
import { MapView, ModuleView } from "./views/MapView";
import { Empty } from "./components/ui";

function Thunderbolt() {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M13.5 2 5 13.2h5.4L9.2 22 19 9.6h-5.9L13.5 2Z" fill="currentColor" /></svg>;
}

function FolderBox({ onSettings }: { onSettings: () => void }) {
  const { folder, openFolder, reload, loadedAt, loading } = useStore();
  // No app abre o diálogo nativo; no navegador (bun run dev) não há diálogo, então abre as configurações.
  const abrir = async () => { if (!inApp) onSettings(); else await openFolder(); };
  return (
    <div className="source">
      <p className="folder" title={folder}>{folder ? folder.split("/").filter(Boolean).slice(-2).join("/") : "Nenhuma pasta aberta"}</p>
      <div className="source-actions">
        <button onClick={abrir}>Open Folder…</button>
        <button onClick={reload} disabled={loading || !folder} title="Lê de novo os arquivos da pasta e o backlog.">Reler</button>
      </div>
      {folder && <p className="meta">{loading ? "Lendo os documentos…" : loadedAt && `Lido às ${loadedAt}`}</p>}
    </div>
  );
}

function Sidebar({ section, onSearch, onSettings }: { section: string; onSearch: () => void; onSettings: () => void }) {
  const { model, backlog, backlogError } = useStore();
  const [dark, setDark] = useState(() => (localStorage.getItem("thunder.theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark");
  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; localStorage.setItem("thunder.theme", dark ? "dark" : "light"); }, [dark]);
  const nav: [string, string, number | undefined][] = [
    ["mapa", "Mapa", model?.map?.modules.length], ["mandamentos", "Mandamentos", model?.mands.size], ["pdr", "Regras de produto (PDR)", model?.pdrs.size],
    ["adr", "Decisões técnicas (ADR)", model?.adrs.size], ["rfc", "Propostas (RFC)", model?.rfcs.size], ["planos", "Planos de branch (tasks)", model?.planos.length], ["doc", "Modelos e outros", model?.others.length],
  ];
  const abertos = backlog ? [...backlog.byId.values()].filter(isOpen).length : 0;
  return (
    <nav className="rail">
      <a className="brand" href="#/mapa"><Thunderbolt /><span>Thunder</span></a>
      <button className="search-btn" onClick={onSearch}><span>Buscar regra, decisão, item…</span><kbd>⌘K</kbd></button>
      <ul className="nav">
        {nav.map(([k, label, n]) => <li key={k}><a href={`#/${k}`} className={section === k || (k === "mapa" && section === "") ? "on" : ""}><span>{label}</span>{n !== undefined && <span className="count">{n}</span>}</a></li>)}
      </ul>
      <div className="rail-foot">
        <FolderBox onSettings={onSettings} />
        <p className={`meta bk-state${backlogError ? " bad" : ""}`}>{backlog ? `Backlog: ${backlog.byId.size} itens, ${abertos} abertos` : backlogError ? "Backlog indisponível" : "Carregando o backlog…"}</p>
        <div className="source-actions"><button onClick={onSettings}>Configurações</button><button onClick={() => setDark((d) => !d)}>{dark ? "Tema claro" : "Tema escuro"}</button></div>
      </div>
    </nav>
  );
}

interface Hit { route: string; id: string; title: string; kind: string; hay: string }
function Palette({ onClose }: { onClose: () => void }) {
  const { model, backlog } = useStore();
  const [q, setQ] = useState(""), [sel, setSel] = useState(0);
  const all = useMemo(() => {
    const hits: Hit[] = [];
    if (model) {
      for (const m of model.map?.modules ?? []) hits.push({ route: `#/mapa/${m.slug}`, id: "Módulo", title: m.name, kind: "Módulo", hay: m.name + " " + m.components.join(" ") + " " + m.responsibility });
      for (const p of model.pdrs.values()) hits.push({ route: `#/pdr/${p.n}`, id: p.id, title: p.title, kind: "PDR", hay: `${p.id} RN${p.n} ${p.title} ${p.component} ${p.body}` });
      for (const a of model.adrs.values()) hits.push({ route: `#/adr/${a.n}`, id: a.id, title: a.title, kind: "ADR", hay: `${a.id} ${a.title} ${a.body}` });
      for (const r of model.rfcs.values()) hits.push({ route: `#/rfc/${r.n}`, id: r.id, title: r.title, kind: "RFC", hay: `${r.id} ${r.title} ${r.body}` });
      for (const m of model.mands.values()) hits.push({ route: `#/mandamentos/${m.n}`, id: `Mandamento ${m.n}`, title: m.title, kind: "Mandamento", hay: `mandamento ${m.n} ${m.title} ${m.body}` });
      for (const p of model.planos) hits.push({ route: `#/planos/${encodeURIComponent(p.branch)}`, id: p.branch, title: p.title, kind: "Plano", hay: `${p.branch} ${p.title} ${p.body}` });
    }
    for (const i of backlog?.byId.values() ?? []) hits.push({ route: `#/bk/${i.id}`, id: i.id, title: i.title, kind: "Backlog", hay: `${i.id} ${i.title} ${i.description ?? ""}` });
    return hits.map((h) => ({ ...h, hay: h.hay.toLowerCase(), head: `${h.id} ${h.title}`.toLowerCase() }));
  }, [model, backlog]);
  const res = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^(pdr|rn)\s+(\d)/, "$1$2");
    if (!t) return [];
    const words = t.split(/\s+/);
    const a = all.filter((h) => words.every((w) => h.head.includes(w)));
    const exact = a.filter((h) => h.id.toLowerCase() === t || h.id.toLowerCase().replace(/\s/g, "") === t.replace(/\s/g, ""));
    const b = all.filter((h) => !a.includes(h) && words.every((w) => h.hay.includes(w)));
    return [...new Set([...exact, ...a, ...b])].slice(0, 40);
  }, [q, all]);
  useEffect(() => setSel(0), [q]);
  const open = (h?: Hit) => { if (h) { go(h.route); onClose(); } };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input autoFocus placeholder="PDR107, split, contrato, M-236…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, res.length - 1)); } if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); } if (e.key === "Enter") open(res[sel]); }} />
        <ul>
          {res.map((h, i) => <li key={h.route} className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => open(h)}><span className="ref-id">{h.id}</span><span className="ref-title">{h.title}</span><span className="meta">{h.kind}</span></li>)}
          {q.trim() && !res.length && <li className="none">Nada encontrado nesta pasta nem no backlog.</li>}
          {!q.trim() && <li className="none">Digite um id ou uma palavra. Procura no título primeiro, depois no texto.</li>}
        </ul>
      </div>
    </div>
  );
}

function Settings({ onClose }: { onClose: () => void }) {
  const { config, saveConfig, model, folder, setFolder } = useStore();
  const [c, setC] = useState<Config>({ ...config!, folder });
  const [alias, setAlias] = useState(() => Object.entries(config!.module_alias).map(([k, v]) => `${k} = ${v}`).join("\n"));
  const [err, setErr] = useState("");
  const slugs = model?.map?.modules.map((m) => m.slug) ?? [];
  const salvar = async () => {
    const module_alias: Record<string, string> = {};
    for (const l of alias.split("\n")) { const [k, v] = l.split("=").map((s) => s.trim()); if (k && v) module_alias[k] = v; }
    try { await saveConfig({ ...c, folder: config!.folder, module_alias }); if (c.folder !== folder) await setFolder(c.folder); onClose(); } catch (e: any) { setErr(String(e.message ?? e)); }
  };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Configurações</h2>
        <label>Pasta aberta nesta janela<input value={c.folder} onChange={(e) => setC({ ...c, folder: e.target.value })} /></label>
        <p className="hint">A raiz do projeto (o Thunder lê a pasta docs/ dentro dela) ou a própria pasta de docs. É a mesma de File, Open Folder.</p>
        <label>Arquivo .env do backlog<input value={c.backlog_env} onChange={(e) => setC({ ...c, backlog_env: e.target.value })} /></label>
        <p className="hint">Precisa de BACKLOG_API_URL e BACKLOG_API_TOKEN. O token fica na casca do app e não chega à interface. O Thunder só lê.</p>
        <label>Módulo do backlog = pasta do módulo no mapa<textarea rows={8} value={alias} onChange={(e) => setAlias(e.target.value)} /></label>
        <p className="hint">Uma linha por equivalência. Pastas de módulo nesta pasta: {slugs.join(", ") || "nenhuma"}.</p>
        {err && <p className="warn">{err}</p>}
        <div className="dialog-actions"><button onClick={onClose}>Cancelar</button><button className="primary" onClick={salvar}>Salvar</button></div>
      </div>
    </div>
  );
}

function CitePopover() {
  const { model, backlog } = useStore();
  const [st, setSt] = useState<{ p: Preview; x: number; y: number; below: boolean } | null>(null);
  const ref = useRef({ model, backlog });
  ref.current = { model, backlog };
  useEffect(() => {
    const over = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.("a.cite") as HTMLElement | null;
      if (!a) return setSt(null);
      const r = a.getBoundingClientRect(), below = r.top < 190;
      setSt({ p: previewOf(a.dataset.k as Key, ref.current.model, ref.current.backlog), x: Math.min(Math.max(r.left, 12), innerWidth - 372), y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const hide = () => setSt(null);
    document.addEventListener("mouseover", over); addEventListener("hashchange", hide); document.addEventListener("scroll", hide, true);
    return () => { document.removeEventListener("mouseover", over); removeEventListener("hashchange", hide); document.removeEventListener("scroll", hide, true); };
  }, []);
  if (!st) return null;
  return (
    <div className={`popover${st.below ? "" : " above"}${st.p.missing ? " missing" : ""}`} style={{ left: st.x, top: st.y }} role="tooltip">
      <p className="pop-head"><strong>{st.p.label}</strong>{st.p.status && <span className="meta">{st.p.status}</span>}</p>
      {st.p.title && <p className="pop-title">{st.p.title}</p>}
      {st.p.text && <p className="pop-text">{st.p.text}</p>}
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const { model, loading, error, config, folder, openFolder, reload } = useStore();
  const [palette, setPalette] = useState(false), [settings, setSettings] = useState(false);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  useEffect(() => onMenu((id) => { if (id === "open_folder") openFolder(); else if (id === "reload") reload(); }), [openFolder, reload]);
  const abrirPasta = async () => { if (!inApp) setSettings(true); else await openFolder(); };
  useEffect(() => { main.current?.querySelectorAll(".page, .side").forEach((el) => el.scrollTo(0, 0)); main.current?.scrollTo(0, 0); }, [route.section, route.id]);

  let view;
  const { section: s, id } = route;
  if (config && !folder && !loading) view = <Empty title="Abra a pasta do projeto"><p>Aponte para a raiz do projeto ou para a pasta de docs. O Thunder lê os arquivos como estão no disco: mapa, PDR, ADR, RFC, mandamentos e planos de branch.</p><button className="primary" onClick={abrirPasta}>Open Folder…</button><p className="meta">Também em File, Open Folder (⌘O). Para ver outra branch ao mesmo tempo, File, New Window (⌘N) e abra a pasta dela.</p></Empty>;
  else if (error) view = <Empty title="Não deu para ler os documentos"><p>{error}</p><button className="primary" onClick={abrirPasta}>Open Folder…</button></Empty>;
  else if (!model) view = <Empty title={loading ? "Lendo os documentos…" : "Sem documentos"} />;
  else if (s === "mapa") view = id ? <ModuleView slug={id} /> : <MapView nivel={route.query.get("nivel") ?? ""} />;
  else if (s === "pdr") view = id ? <PdrView n={+id} /> : <PdrIndex query={route.query} />;
  else if (s === "adr") view = id ? <AdrView n={+id} /> : <AdrIndex />;
  else if (s === "rfc") view = id ? <RfcView n={+id} /> : <RfcIndex />;
  else if (s === "mandamentos") view = <MandView n={+id || 0} />;
  else if (s === "planos") view = <PlanosView id={id} />;
  else if (s === "doc") view = <OtherView path={id} />;
  else if (s === "bk") view = <BacklogView id={id} />;
  else view = <Empty title="Página não encontrada" />;

  return (
    <div className="app">
      <Sidebar section={s} onSearch={() => setPalette(true)} onSettings={() => setSettings(true)} />
      <main ref={main}>
        {model && model.warnings.length > 0 && s === "mapa" && !id && <div className="warnings">{model.warnings.map((w) => <p key={w}>{w}</p>)}</div>}
        {view}
      </main>
      {palette && <Palette onClose={() => setPalette(false)} />}
      {settings && config && <Settings onClose={() => setSettings(false)} />}
      <CitePopover />
    </div>
  );
}
