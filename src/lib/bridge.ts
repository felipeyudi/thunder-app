/** Porta única para a casca. No app é o Rust (invoke); no `bun run dev` é a ponte do vite.config.ts. */
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { open } from "@tauri-apps/plugin-dialog";

export interface Config { folder: string; backlog_env: string; module_alias: Record<string, string> }
export interface RawDoc { path: string; content: string }
export interface BacklogData { work_items: any[]; tickets: any[]; web: string }

export const inApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (inApp) return invoke<T>(cmd, args);
  const r = await fetch(`/__bridge/${cmd}`, { method: "POST", body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.ok as T;
}

export const configGet = () => call<Config>("config_get");
export const configSet = (config: Config) => call<void>("config_set", { config });
export const docs = (folder: string) => call<RawDoc[]>("docs", { folder });
export const backlog = (backlogEnv: string) => call<BacklogData>("backlog", { backlogEnv });

/** Diálogo nativo de pasta. Devolve null se o diálogo for cancelado, ou fora do app (no navegador). */
export async function pickFolder(atual?: string): Promise<string | null> {
  if (!inApp) return null;
  const p = await open({ directory: true, multiple: false, defaultPath: atual || undefined, title: "Open Folder" });
  return typeof p === "string" ? p : null;
}

/** Itens do menu File: "open_folder" e "reload". */
export function onMenu(fn: (id: string) => void): () => void {
  if (!inApp) return () => {};
  const un = getCurrentWebviewWindow().listen<string>("menu", (e) => fn(e.payload));
  return () => { un.then((f) => f()); };
}

/** A janela principal é a que lembra a pasta entre aberturas do app. No navegador só existe uma. */
export const isMainWindow = !inApp || getCurrentWebviewWindow().label === "main";
export const setTitle = (title: string) => (inApp ? call<void>("set_title", { title }) : Promise.resolve((document.title = title) as unknown as void));
