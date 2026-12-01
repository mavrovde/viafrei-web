/**
 * check_backends: the site's code and configuration name no backend but viafrei-api, and viafrei-mcp only
 * for the example asks, wherever the site shows them (viafrei-web#51; the owner's decisions 4, 6 and 7 in #55).
 *
 *   node scripts/check_backends.ts            judge this repository
 *   BACKENDS_ROOT=<dir> node scripts/…        judge a copy (the self-test does this, nothing else)
 *
 * What it reads, and what fails:
 *   1. the runtime code: packages/web/src, packages/web/astro.config.mjs and packages/design/src (tests and
 *      e2e files are not runtime). Comment lines are not read.
 *      - an environment variable the code reads (`env["X"]`, `process.env.X`, `import.meta.env.X`, a
 *        `"X_URL"`-shaped constant) that scripts/backends.allow does not list;
 *      - a network module import (node:http, node:dns, undici, ws, a database client, …) not listed;
 *        node:net is allowed for its address helpers alone (isIP, isIPv4, isIPv6, BlockList, SocketAddress);
 *      - a URL whose host is not listed, in a file that makes a call (fetch, request, WebSocket,
 *        EventSource, XMLHttpRequest, sendBeacon, importScripts); and anywhere in the code, a URL whose host
 *        is a service name, an IP address or a cluster-internal name. A public host in a file that makes no
 *        call is a link the page prints, not a backend;
 *      - an import(x) or require(x) of a computed name (the module it loads cannot be judged);
 *      - an `mcp` entry used outside its scope: the viafrei-mcp address read, named or handed on anywhere
 *        but the example asks, wherever the site shows them (decision 4).
 *   2. the configuration: the `web` service of docker-compose.yml (its environment keys, every URL in it and
 *      every service it depends on) and the Dockerfile's ENV keys and the URLs of its ENV, HEALTHCHECK, CMD
 *      and ENTRYPOINT lines.
 *   3. the allow list itself: an entry nothing uses any more is stale and fails, so a `pending` backend
 *      leaves the list in the change that stops reaching it.
 *
 * Exit 0 = every rule holds; 1 = a rule is broken, each named with its file and line; 2 = could not judge
 * (no allow list or a malformed line, too few runtime files, no `web` service, no Dockerfile): "could not
 * check" is never "passed".
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOW_FILE = "scripts/backends.allow";
export const CLASSES = ["api", "mcp", "self", "setting", "browser", "pending"] as const;
export type BackendClass = (typeof CLASSES)[number];
export const KINDS = ["env", "host", "module", "field"] as const;
export type EntryKind = (typeof KINDS)[number];

export type Entry = {
  readonly cls: BackendClass;
  readonly kind: EntryKind;
  readonly value: string;
  /** Paths from the root; one ending in `/` is a directory. Undefined: anywhere. */
  readonly scope: readonly string[] | undefined;
  readonly until: string | undefined;
  readonly line: number;
};

export class Unjudgeable extends Error {}

/** The fewest runtime files a sweep must read; fewer means the paths moved and a sweep over nothing would pass. */
export const MIN_CODE_FILES = 20;

const CODE_DIRS = ["packages/web/src", "packages/design/src"];
const CODE_FILES = ["packages/web/astro.config.mjs"];
const CODE_EXT = /\.(?:ts|mts|mjs|js|astro|svelte)$/u;
const NOT_RUNTIME = /\.(?:test|e2e|spec)\.[a-z]+$/u;

/** Network modules: a runtime import of one is a backend. Bare names; a `node:` prefix is the same module. */
const NETWORK_MODULES = new Set([
  "http", "https", "http2", "net", "tls", "dgram", "dns", "dns/promises", "undici", "axios", "got", "node-fetch",
  "cross-fetch", "isomorphic-fetch", "ky", "superagent", "needle", "request", "ws", "socket.io-client", "pg", "postgres",
  "mysql", "mysql2", "mongodb", "ioredis", "redis", "amqplib", "kafkajs", "nats", "@grpc/grpc-js",
]);
/** node:net's pure helpers: they parse addresses and open nothing. */
const NET_HELPERS = new Set(["isIP", "isIPv4", "isIPv6", "BlockList", "SocketAddress"]);

const CALL_RE = /\bfetch\s*\(|\.request\s*\(|\bnew\s+(?:WebSocket|EventSource|XMLHttpRequest)\b|\bsendBeacon\s*\(|\bimportScripts\s*\(/u;
const URL_RE = /\b(?:https?|wss?):\/\/([A-Za-z0-9*][A-Za-z0-9*._-]*(?::\d+)?)(\/[^\s"'`<>)]*)?/gu;
/** XML namespace names: identifiers that look like URLs and are never fetched. */
const NAMESPACE_RE = /^www\.w3\.org\/(?:2000\/svg|1999\/xhtml|1999\/xlink|XML\/1998\/namespace|2000\/xmlns\/)$/u;
const ENV_READ_RE = /(?:process\.env|import\.meta\.env|\benv)\s*(?:\??\.\s*([A-Z][A-Z0-9_]*)\b|\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\])/gu;
const ENV_DESTRUCTURE_RE = /\{([^}]*)\}\s*=\s*(?:process\.env|import\.meta\.env)\b/gu;
const ENV_CONST_RE = /["'`]([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_(?:URL|URI|ORIGIN|HOST|HOSTNAME|ENDPOINT|ADDR|ADDRESS|KEY|TOKEN|DSN|SECRET))["'`]/gu;
const IMPORT_RE = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*["']([^"'\s]+)["']/gu;
/** import(x) or require(x) of a computed name could load any module: refused, so the import rule cannot be walked around. */
const COMPUTED_IMPORT_RE = /\b(?:import|require)\s*\(\s*(?!["'\s)])/u;
const NET_NAMED_RE = /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["'](?:node:)?net["']/u;

export function parseAllow(text: string): Entry[] {
  const out: Entry[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.replace(/#(?!\d).*$/u, "").trim();
    if (line === "") return;
    const [cls, spec, ...rest] = line.split(/\s+/u);
    const n = i + 1;
    if (cls === undefined || !(CLASSES as readonly string[]).includes(cls)) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: unknown class '${cls ?? ""}' (${CLASSES.join(", ")})`);
    const m = /^([a-z]+):(.+)$/u.exec(spec ?? "");
    if (m === null || !(KINDS as readonly string[]).includes(m[1] ?? "")) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: '${spec ?? ""}' is not <kind>:<value> (${KINDS.join(", ")})`);
    let scope: string[] | undefined;
    let until: string | undefined;
    for (const r of rest) {
      if (r.startsWith("scope=") && scope === undefined) scope = r.slice(6).split(",").filter((p) => p !== "");
      else if (/^until=#\d+$/u.test(r) && until === undefined) until = r.slice(6);
      else throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: '${r}' is neither scope=<paths> nor until=#<issue>, or repeats one`);
    }
    if (cls === "pending" && until === undefined) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: a pending entry names the issue that removes it (until=#N)`);
    if (cls !== "pending" && until !== undefined) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: only a pending entry has until=`);
    if (cls === "mcp" && (scope === undefined || scope.length === 0)) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: an mcp entry is scoped to the example asks, wherever the site shows them (decision 4) (scope=…)`);
    if (scope !== undefined && scope.length === 0) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: an empty scope`);
    out.push({ cls: cls as BackendClass, kind: m[1] as EntryKind, value: m[2] ?? "", scope, until, line: n });
  });
  if (out.length === 0) throw new Unjudgeable(`${ALLOW_FILE} lists nothing`);
  const seen = new Set<string>();
  for (const e of out) {
    const k = `${e.kind}:${e.value}`;
    if (seen.has(k)) throw new Unjudgeable(`${ALLOW_FILE}:${String(e.line)}: ${k} is listed twice`);
    seen.add(k);
  }
  return out;
}

/** The code of a file with its comment lines blanked (line numbers kept) and trailing `// …` comments cut. */
export function codeLines(text: string): string[] {
  let inBlock = false;
  return text.split("\n").map((l) => {
    const t = l.trim();
    if (inBlock) {
      if (t.includes("*/")) inBlock = false;
      return "";
    }
    if (t.startsWith("/*") || t.startsWith("<!--")) {
      if (!t.includes(t.startsWith("/*") ? "*/" : "-->")) inBlock = true;
      return "";
    }
    if (t.startsWith("//") || t.startsWith("*")) return "";
    return l.replace(/\s+\/\/(?:\s.*)?$/u, "");
  });
}

const normModule = (m: string): string => m.replace(/^node:/u, "");
const isInternalHost = (host: string): boolean => {
  const h = host.replace(/:\d+$/u, "").toLowerCase();
  return !h.includes(".") || /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(h) || /\.(?:svc|local|internal|localhost|cluster\.local)$/u.test(h) || h === "localhost";
};
export function hostMatches(entry: string, host: string): boolean {
  const e = entry.toLowerCase();
  const h = host.toLowerCase();
  if (e === h) return true;
  if (!e.includes(":") && h.replace(/:\d+$/u, "") === e) return true;
  if (e.startsWith("*.")) {
    const bare = h.replace(/:\d+$/u, "");
    return bare === e.slice(2) || bare.endsWith(e.slice(1));
  }
  return false;
}
const inScope = (e: Entry, file: string): boolean =>
  e.scope === undefined || e.scope.some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p));

function walk(dir: string, acc: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    if (name === "node_modules" || name === "dist") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (CODE_EXT.test(name) && !NOT_RUNTIME.test(name)) acc.push(p);
  }
}

/** The `web` service block of a compose file, with each line's number. */
export function composeService(text: string, name: string): { readonly line: number; readonly text: string }[] {
  const out: { line: number; text: string }[] = [];
  let on = false;
  text.split("\n").forEach((l, i) => {
    if (l === `  ${name}:`) { on = true; return; }
    if (on && (/^ {2}[A-Za-z0-9_-]+:/u.test(l) || /^[A-Za-z]/u.test(l))) on = false;
    if (on) out.push({ line: i + 1, text: l });
  });
  return out;
}

export type Verdict = { readonly code: 0 | 1 | 2; readonly lines: readonly string[] };

export function checkBackends(root: string): Verdict {
  let entries: Entry[];
  try {
    const allow = join(root, ALLOW_FILE);
    if (!existsSync(allow)) throw new Unjudgeable(`no ${ALLOW_FILE}`);
    entries = parseAllow(readFileSync(allow, "utf8"));
  } catch (e) {
    if (e instanceof Unjudgeable) return { code: 2, lines: [`✗ backends: could not check — ${e.message}`] };
    throw e;
  }
  const byKind = (k: EntryKind): Entry[] => entries.filter((e) => e.kind === k);
  const used = new Set<Entry>();
  const problems: string[] = [];
  const fail = (where: string, what: string): void => { problems.push(`  ✗ ${where}: ${what}`); };

  const findEnv = (name: string): Entry | undefined => byKind("env").find((e) => e.value === name);
  const findHost = (host: string): Entry | undefined => byKind("host").find((e) => hostMatches(e.value, host));
  const findModule = (m: string): Entry | undefined => byKind("module").find((e) => normModule(e.value) === normModule(m));

  const judgeEnv = (name: string, where: string, file: string | undefined): void => {
    const e = findEnv(name);
    if (e === undefined) { fail(where, `the environment variable ${name} is not in ${ALLOW_FILE}: the site reaches viafrei-api only (and viafrei-mcp for the example asks, wherever the site shows them (decision 4))`); return; }
    used.add(e);
    if (file !== undefined && !inScope(e, file)) fail(where, `${name} is viafrei-mcp's address, read outside the example asks, wherever the site shows them (decision 4) (its scope in ${ALLOW_FILE})`);
  };
  const judgeHost = (host: string, where: string, file: string | undefined): void => {
    const e = findHost(host);
    if (e === undefined) { fail(where, `the host ${host} is not in ${ALLOW_FILE}: the site reaches viafrei-api only (and viafrei-mcp for the example asks, wherever the site shows them (decision 4))`); return; }
    used.add(e);
    if (file !== undefined && !inScope(e, file)) fail(where, `${host} is viafrei-mcp, named outside the example asks, wherever the site shows them (decision 4) (its scope in ${ALLOW_FILE})`);
  };

  // --- 1. the runtime code ---------------------------------------------------------------------------
  const files: string[] = [];
  for (const d of CODE_DIRS) walk(join(root, d), files);
  for (const f of CODE_FILES) if (existsSync(join(root, f))) files.push(join(root, f));
  if (files.length < MIN_CODE_FILES) return { code: 2, lines: [`✗ backends: could not check — found only ${String(files.length)} runtime file(s); a sweep over nothing would pass`] };

  const fields = byKind("field");
  for (const abs of files) {
    const file = relative(root, abs).split("\\").join("/");
    const lines = codeLines(readFileSync(abs, "utf8"));
    const calls = lines.some((l) => CALL_RE.test(l));
    const whole = lines.join("\n");
    lines.forEach((l, i) => {
      if (l === "") return;
      const where = `${file}:${String(i + 1)}`;
      const names = new Set<string>();
      for (const m of l.matchAll(ENV_READ_RE)) names.add(m[1] ?? m[2] ?? "");
      for (const m of l.matchAll(ENV_CONST_RE)) names.add(m[1] ?? "");
      for (const m of l.matchAll(ENV_DESTRUCTURE_RE)) for (const k of (m[1] ?? "").split(",")) names.add(k.trim().split(/\s*[:=]\s*/u)[0] ?? "");
      for (const n of names) if (n !== "") judgeEnv(n, where, file);
      for (const m of l.matchAll(URL_RE)) {
        const host = m[1] ?? "";
        if (NAMESPACE_RE.test(`${host}${m[2] ?? ""}`)) continue;
        if (calls || isInternalHost(host)) judgeHost(host, where, file);
        else { const e = findHost(host); if (e !== undefined) used.add(e); }
      }
      if (COMPUTED_IMPORT_RE.test(l)) fail(where, "an import or require of a computed name: the gate cannot tell which module it loads; name the module");
      for (const m of l.matchAll(IMPORT_RE)) {
        const spec = m[1] ?? "";
        if (!NETWORK_MODULES.has(normModule(spec))) continue;
        const e = findModule(spec);
        if (e !== undefined) { used.add(e); if (!inScope(e, file)) fail(where, `${spec} is imported outside its scope in ${ALLOW_FILE}`); continue; }
        if (normModule(spec) === "net") {
          const named = NET_NAMED_RE.exec(l);
          const names2 = named?.[1]?.split(",").map((s) => s.trim().replace(/^type\s+/u, "").split(/\s+as\s+/u)[0] ?? "").filter((s) => s !== "");
          if (names2 !== undefined && names2.length > 0 && names2.every((s) => NET_HELPERS.has(s))) continue;
        }
        fail(where, `the network module ${spec} is not in ${ALLOW_FILE}: the site opens no connection but to viafrei-api (and viafrei-mcp for the example asks, wherever the site shows them (decision 4))`);
      }
    });
    for (const e of fields) {
      const re = new RegExp(`\\b${e.value}\\b`, "u");
      if (!re.test(whole)) continue;
      used.add(e);
      if (!inScope(e, file)) {
        const at = lines.findIndex((l) => re.test(l));
        fail(`${file}:${String(at + 1)}`, `${e.value} carries viafrei-mcp's address and is used outside the example asks, wherever the site shows them (decision 4) (its scope in ${ALLOW_FILE})`);
      }
    }
  }

  // --- 2. the configuration ----------------------------------------------------------------------------
  const compose = join(root, "docker-compose.yml");
  if (!existsSync(compose)) return { code: 2, lines: ["✗ backends: could not check — no docker-compose.yml"] };
  const web = composeService(readFileSync(compose, "utf8"), "web");
  if (web.length === 0) return { code: 2, lines: ["✗ backends: could not check — docker-compose.yml has no 'web' service"] };
  let section = "";
  for (const { line, text } of web) {
    const where = `docker-compose.yml:${String(line)}`;
    const t = text.trim();
    if (t === "" || t.startsWith("#")) continue;
    const top = /^ {4}([a-z_]+):/u.exec(text);
    if (top !== null) section = top[1] ?? "";
    else if (section === "environment") {
      const kv = /^ {6}(?:- )?([A-Za-z_][A-Za-z0-9_]*)\s*[:=]/u.exec(text);
      if (kv !== null) judgeEnv(kv[1] ?? "", where, undefined);
    } else if (section === "depends_on") {
      const dep = /^ {6}(?:- )?([A-Za-z0-9_-]+)/u.exec(text);
      if (dep !== null) judgeHost(dep[1] ?? "", where, undefined);
    }
    for (const m of t.matchAll(URL_RE)) judgeHost(m[1] ?? "", where, undefined);
  }
  const dockerfile = join(root, "Dockerfile");
  if (!existsSync(dockerfile)) return { code: 2, lines: ["✗ backends: could not check — no Dockerfile"] };
  readFileSync(dockerfile, "utf8").split("\n").forEach((l, i) => {
    const where = `Dockerfile:${String(i + 1)}`;
    const env = /^ENV\s+(.+)$/u.exec(l);
    if (env !== null) {
      const body = env[1] ?? "";
      const pairs = [...body.matchAll(/([A-Za-z_][A-Za-z0-9_]*)=/gu)].map((m) => m[1] ?? "");
      for (const k of pairs.length > 0 ? pairs : [body.split(/\s+/u)[0] ?? ""]) judgeEnv(k, where, undefined);
    }
    if (/^(?:ENV|HEALTHCHECK|CMD|ENTRYPOINT)\b/u.test(l)) for (const m of l.matchAll(URL_RE)) judgeHost(m[1] ?? "", where, undefined);
  });

  // --- 3. the allow list holds nothing stale -----------------------------------------------------------
  for (const e of entries) {
    if (!used.has(e)) fail(`${ALLOW_FILE}:${String(e.line)}`, `${e.cls} ${e.kind}:${e.value} is stale: nothing in the code or the configuration uses it any more; remove the line`);
  }

  const pending = entries.filter((e) => e.cls === "pending");
  if (problems.length === 0) {
    return { code: 0, lines: [`✓ backends — ${String(files.length)} runtime file(s), the web service and the Dockerfile name no backend but viafrei-api (and viafrei-mcp for the example asks, wherever the site shows them (decision 4)); ${String(pending.length)} pending entr${pending.length === 1 ? "y" : "ies"} still to remove (${[...new Set(pending.map((e) => e.until))].join(", ")})`] };
  }
  return { code: 1, lines: [...problems, `✗ backends: ${String(problems.length)} problem(s)`] };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const v = checkBackends(process.env["BACKENDS_ROOT"] ?? join(fileURLToPath(new URL(".", import.meta.url)), ".."));
  for (const l of v.lines) (v.code === 0 ? console.log : console.error)(l);
  process.exit(v.code);
}
