/** Roda o parser contra os docs reais de um repositório: `THUNDER_REPO=<repo> [THUNDER_REF=origin/develop] bun test`. Sem THUNDER_REPO, só o teste de citações roda. */
import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { buildModel, citesOf, resolveModule } from "./model";

const repo = process.env.THUNDER_REPO ?? "";
const ref = process.env.THUNDER_REF ?? "origin/develop";
const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });
const raw = !repo ? [] : git("ls-tree", "-r", "--name-only", ref, "docs").split("\n").filter((p) => p.endsWith(".md")).map((path) => ({ path, content: git("show", `${ref}:${path}`) }));
const model = buildModel(raw);

test("o plano se liga à RFC pela linha RFC:", () => {
  const m = buildModel([
    { path: "docs/rfc/0002-x.md", content: "---\nstatus: aplicada\nbacklog: M-1\n---\n# RFC 0002 · X\n\n## Proposta\ntexto\n" },
    { path: "docs/tasks/feature/x.md", content: "# feature/x · X\n\n- Backlog: M-1\n- RFC: 0002 (aplicada)\n\n- [x] um\n- [ ] dois\n" },
    { path: "docs/tasks/fix/y.md", content: "# fix/y · Y\n\n- Backlog: B-2\n- RFC: dispensada, correção de 2026\n" },
  ]);
  expect((m.citedBy.get("rfc:2") ?? []).map((r) => r.id)).toEqual(["feature/x"]);
  expect(m.planos.find((p) => p.branch === "feature/x")).toMatchObject({ done: 1, total: 2, backlog: ["M-1"] });
  expect(m.citedBy.get("rfc:2026")).toBeUndefined();
});

test("citações", () => {
  expect([...citesOf("RN107, PDR 118 e Mandamento 4; ADR 0019, RFC 0003, M-236 e B-12; D-R08 e P44 não")].sort())
    .toEqual(["adr:19", "bk:B-12", "bk:M-236", "mand:4", "pdr:107", "pdr:118", "rfc:3"]);
});

test.skipIf(!repo)("mapa: módulos, componentes e conexões", () => {
  expect(model.map).not.toBeNull();
  const mods = model.map!.modules;
  expect(mods.length).toBeGreaterThanOrEqual(10);
  expect(model.map!.actors.length).toBeGreaterThanOrEqual(8);
  for (const m of mods) {
    expect(m.components.length).toBeGreaterThan(0);
    for (const c of m.connected) if (!m.all) expect(resolveModule(mods, c)?.name, `${m.name} -> ${c}`).toBeDefined();
  }
});

test.skipIf(!repo)("toda PDR do arquivo entra no modelo, com status", () => {
  const noArquivo = raw.filter((d) => d.path.endsWith("/pdr.md")).reduce((n, d) => n + (d.content.match(/^#{2,4} PDR\s?\d+/gm)?.length ?? 0), 0);
  expect(model.pdrs.size).toBe(noArquivo);
  const semStatus = [...model.pdrs.values()].filter((p) => !p.status).map((p) => p.id);
  console.log(`PDR: ${model.pdrs.size}; sem status: ${semStatus.length} ${semStatus.slice(0, 12).join(" ")}`);
  console.log(`PDR com componente: ${[...model.pdrs.values()].filter((p) => p.component).length}`);
});

test.skipIf(!repo)("ADR, RFC, mandamentos e planos", () => {
  const n = (re: RegExp) => raw.filter((d) => re.test(d.path)).length;
  expect(model.adrs.size).toBe(n(/^docs\/adr\/\d{4}-/));
  expect(model.rfcs.size).toBe(n(/^docs\/rfc\/\d{4}-/));
  expect(model.planos.length).toBe(n(/^docs\/tasks\//));
  expect(model.mands.size).toBeGreaterThanOrEqual(5);
  for (const r of model.rfcs.values()) { expect(r.status).not.toBe(""); expect(r.sections.length).toBeGreaterThan(3); }
  console.log("RFC:", [...model.rfcs.values()].map((r) => `${r.id} ${r.status} backlog=${r.backlog.join(",")}`).join(" | "));
  console.log("ADR com Atende:", [...model.adrs.values()].filter((a) => a.attends.size).length, "de", model.adrs.size);
  console.log("avisos:", model.warnings);
});
