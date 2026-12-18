import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";

const host = process.env.TAURI_DEV_HOST;

/**
 * Ponte de desenvolvimento: os mesmos comandos da casca Rust (src-tauri/src/lib.rs), servidos em
 * /__bridge/<comando> para abrir a interface no navegador com `bun run dev`. Só existe no servidor
 * de desenvolvimento; o app empacotado fala com o Rust.
 */
function devBridge(): Plugin {
  const cfgFile = join(homedir(), ".config/thunder-dev/config.json");
  const defaults = () => ({
    folder: process.env.THUNDER_FOLDER ?? "",
    backlog_env: process.env.THUNDER_BACKLOG_ENV ?? "",
    module_alias: {},
  });
  const walk = (dir: string, base: string, out: { path: string; content: string }[]) => {
    if (!existsSync(dir)) return;
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) { if (!n.startsWith(".") && n !== "node_modules") walk(p, base, out); }
      else if (n.endsWith(".md")) out.push({ path: relative(base, p), content: readFileSync(p, "utf8") });
    }
  };
  const cmds: Record<string, (a: any) => Promise<unknown> | unknown> = {
    config_get: () => (existsSync(cfgFile) ? { ...defaults(), ...JSON.parse(readFileSync(cfgFile, "utf8")) } : defaults()),
    config_set: ({ config }) => { mkdirSync(join(cfgFile, ".."), { recursive: true }); writeFileSync(cfgFile, JSON.stringify(config, null, 2)); return null; },
    docs: ({ folder }) => {
      if (!existsSync(folder)) throw new Error(`A pasta ${folder} não existe.`);
      const out: { path: string; content: string }[] = [];
      if (existsSync(join(folder, "docs"))) walk(join(folder, "docs"), folder, out);
      else { walk(folder, folder, out); out.forEach((d) => (d.path = "docs/" + d.path)); }
      return out.sort((x, y) => x.path.localeCompare(y.path));
    },
    backlog: async ({ backlogEnv }) => {
      if (!backlogEnv) throw new Error("nenhum arquivo .env do backlog foi apontado nas configurações");
      const env = Object.fromEntries(readFileSync(backlogEnv, "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
      const base = String(env.BACKLOG_API_URL ?? "").replace(/\/+$/, "");
      if (!base) throw new Error(`BACKLOG_API_URL não está em ${backlogEnv}`);
      const get = async (p: string) => { const r = await fetch(base + p, { headers: env.BACKLOG_API_TOKEN ? { authorization: `Bearer ${env.BACKLOG_API_TOKEN}` } : {} }); if (!r.ok) throw new Error(`backlog respondeu ${r.status}`); return r.json(); };
      return { work_items: await get("/api/work-items"), tickets: await get("/api/tickets"), web: env.BACKLOG_PUBLIC_URL ?? base };
    },
  };
  return {
    name: "thunder-dev-bridge",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__bridge", (req, res) => {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", async () => {
          res.setHeader("content-type", "application/json");
          try {
            const fn = cmds[(req.url ?? "").replace(/^\//, "")];
            if (!fn) throw new Error("comando desconhecido");
            res.end(JSON.stringify({ ok: await fn(body ? JSON.parse(body) : {}) }));
          } catch (e: any) { res.end(JSON.stringify({ error: String(e?.stderr || e?.message || e) })); }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devBridge()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || "127.0.0.1",
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
