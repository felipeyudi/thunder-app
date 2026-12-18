import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as bridge from "./lib/bridge";
import { buildBacklogIndex, buildModel, labelOfKey, type BacklogIndex, type Key, type Model } from "./lib/model";

export interface Route { section: string; id: string; query: URLSearchParams }
function parseHash(): Route {
  const h = location.hash.replace(/^#\/?/, "");
  const [path, q = ""] = h.split("?");
  const i = path.indexOf("/");
  return { section: (i < 0 ? path : path.slice(0, i)) || "mapa", id: i < 0 ? "" : decodeURIComponent(path.slice(i + 1)), query: new URLSearchParams(q) };
}
export function useRoute(): Route {
  const [r, setR] = useState(parseHash);
  useEffect(() => { const f = () => setR(parseHash()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return r;
}
export const go = (hash: string) => { location.hash = hash; };

interface Store {
  config: bridge.Config | null; folder: string; setFolder: (f: string) => Promise<void>; model: Model | null; backlog: BacklogIndex | null; backlogError: string; loading: boolean; error: string; loadedAt: string;
  reload: () => void; openFolder: () => Promise<boolean>; saveConfig: (c: bridge.Config) => Promise<void>;
}
const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

const hora = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<bridge.Config | null>(null);
  // A pasta é de cada janela (sessionStorage). A janela principal também grava na configuração, para reabrir nela.
  const [folder, setFolderRaw] = useState<string | null>(sessionStorage.getItem("thunder.folder"));
  const [model, setModel] = useState<Model | null>(null);
  const [backlog, setBacklog] = useState<BacklogIndex | null>(null);
  const [backlogError, setBacklogError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadedAt, setLoadedAt] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => { bridge.configGet().then(setConfig).catch((e) => { setError(String(e.message ?? e)); setLoading(false); }); }, []);

  useEffect(() => { if (config && folder === null) setFolderRaw(bridge.isMainWindow ? config.folder : ""); }, [config, folder]);
  useEffect(() => { if (folder !== null) bridge.setTitle(folder ? `Thunder: ${folder.split("/").filter(Boolean).slice(-2).join("/")}` : "Thunder").catch(() => {}); }, [folder]);

  useEffect(() => {
    if (!config || folder === null) return;
    if (!folder) { setModel(null); setError(""); setLoading(false); return; }
    let dead = false;
    setLoading(true); setError("");
    bridge.docs(folder).then((raw) => {
      if (dead) return;
      if (!raw.length) throw new Error(`A pasta ${folder} não tem arquivo .md.`);
      setModel(buildModel(raw)); setLoadedAt(hora());
    }).catch((e) => { if (!dead) { setError(String(e.message ?? e)); setModel(null); } }).finally(() => { if (!dead) setLoading(false); });
    return () => { dead = true; };
  }, [config === null, folder, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!config) return;
    let dead = false;
    bridge.backlog(config.backlog_env).then((d) => { if (!dead) { setBacklog(buildBacklogIndex(d)); setBacklogError(""); } })
      .catch((e) => { if (!dead) { setBacklog(null); setBacklogError(String(e.message ?? e)); } });
    return () => { dead = true; };
  }, [config?.backlog_env, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const saveConfig = useCallback(async (c: bridge.Config) => { await bridge.configSet(c); setConfig(c); }, []);
  /** File > Open Folder. Devolve false quando não há diálogo nativo (navegador) ou o diálogo foi cancelado. */
  const setFolder = useCallback(async (f: string) => {
    sessionStorage.setItem("thunder.folder", f); setFolderRaw(f);
    if (bridge.isMainWindow) { const c = await bridge.configGet(); await bridge.configSet({ ...c, folder: f }); }
  }, []);
  const openFolder = useCallback(async () => {
    const f = await bridge.pickFolder(folder ?? undefined);
    if (!f) return false;
    await setFolder(f);
    location.hash = "#/mapa";
    return true;
  }, [folder, setFolder]);

  const value = useMemo(() => ({ config, folder: folder ?? "", setFolder, model, backlog, backlogError, loading, error, loadedAt, reload, openFolder, saveConfig }),
    [config, folder, setFolder, model, backlog, backlogError, loading, error, loadedAt, reload, openFolder, saveConfig]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export interface Preview { label: string; title: string; status?: string; text?: string; missing?: boolean }
const corta = (s: string, n = 260) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n).replace(/\s\S*$/, "") + "…" : t; };

/** O que mostrar na prévia de uma citação. `missing` quando o id não existe na origem lida. */
export function previewOf(k: Key, model: Model | null, backlog: BacklogIndex | null): Preview {
  const label = labelOfKey(k), [kind, id] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
  if (kind === "bk") {
    if (!backlog) return { label, title: "Backlog não carregado", missing: true };
    const i = backlog.byId.get(id);
    return i ? { label, title: i.title, status: i.status, text: corta(i.problem ?? i.description ?? "") } : { label, title: "Não existe no backlog", missing: true };
  }
  if (!model) return { label, title: "", missing: true };
  if (kind === "pdr") { const p = model.pdrs.get(+id); return p ? { label: p.id, title: p.title || p.excerpt, status: p.status, text: corta(/^- regra:\s*([\s\S]+?)(?=\n- |\n*$)/m.exec(p.body)?.[1] ?? p.body) } : { label, title: "Não existe nesta pasta", missing: true }; }
  if (kind === "adr") { const a = model.adrs.get(+id); return a ? { label, title: a.title, status: a.status } : { label, title: "Não existe nesta pasta", missing: true }; }
  if (kind === "rfc") { const r = model.rfcs.get(+id); return r ? { label, title: r.title, status: r.status } : { label, title: "Não existe nesta pasta", missing: true }; }
  const m = model.mands.get(+id);
  return m ? { label, title: m.title } : { label, title: "Não existe nesta pasta", missing: true };
}
