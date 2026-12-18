import MarkdownIt from "markdown-it";
import { memo, useMemo } from "react";
import { citeRegex, keyOfMatch, routeOfKey, type Key } from "../lib/model";
import { previewOf, useStore } from "../state";

const md = new MarkdownIt({ html: false, linkify: true, typographer: false });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Troca cada id citado (PDR107, ADR 0019, M-236...) por um link, fora de <a> e de <pre>. */
export function linkify(html: string, missing: (k: Key) => boolean, self?: Key): string {
  let skip = 0;
  return html.split(/(<[^>]+>)/).map((part) => {
    if (part.startsWith("<")) {
      if (/^<(a|pre)\b/i.test(part)) skip++;
      else if (/^<\/(a|pre)>/i.test(part)) skip = Math.max(0, skip - 1);
      return part;
    }
    if (skip) return part;
    return part.replace(citeRegex(), (...args) => {
      const m = args.slice(0, 6) as unknown as RegExpMatchArray;
      const k = keyOfMatch(m);
      if (k === self) return `<strong>${m[0]}</strong>`;
      return `<a class="cite${missing(k) ? " cite-missing" : ""}" data-k="${k}" href="${routeOfKey(k)}">${m[0]}</a>`;
    });
  }).join("");
}

/** Link relativo entre docs (commandments.md, contract/pdr.md) vira rota do Thunder. */
function rewriteLinks(html: string, base: string): string {
  return html.replace(/<a href="([^"]+)"/g, (all, href: string) => {
    if (/^(https?:|mailto:|#)/.test(href)) return /^https?:/.test(href) ? `<a class="ext" target="_blank" rel="noreferrer" href="${href}"` : all;
    const parts = (base + href.split("#")[0]).split("/");
    const out: string[] = [];
    for (const p of parts) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
    const path = out.join("/");
    let route = `#/doc/${encodeURIComponent(path)}`;
    if (/^docs\/(commandments|mandamentos)\.md$/.test(path)) route = "#/mandamentos";
    else if (/^docs\/(map|mapa)\.md$/.test(path)) route = "#/mapa";
    else if (/^docs\/[^/]+\/pdr\.md$/.test(path)) route = `#/mapa/${path.split("/")[1]}`;
    else { const a = /^docs\/(adr|rfc)\/(\d{4})-/.exec(path); if (a) route = `#/${a[1]}/${+a[2]}`; }
    return `<a href="${esc(route)}"`;
  });
}

interface Props { src: string; base?: string; self?: Key; className?: string; inline?: boolean }
export const Md = memo(function Md({ src, base = "docs/", self, className = "", inline }: Props) {
  const { model, backlog } = useStore();
  const html = useMemo(() => {
    const raw = inline ? md.renderInline(src) : md.render(src);
    return linkify(rewriteLinks(raw, base), (k) => !!previewOf(k, model, backlog).missing && (k.startsWith("bk:") ? !!backlog : true), self);
  }, [src, base, self, inline, model, backlog]);
  const Tag = inline ? "span" : "div";
  return <Tag className={`${inline ? "" : "prose "}${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
});
