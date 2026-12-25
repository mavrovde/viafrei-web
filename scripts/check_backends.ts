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
/** An environment variable read as a property (`env.X`, `process.env?.X`, `processEnv().X`) or by index (`env["X"]`). */
const ENV_DOT_RE = /(?:process\.env|import\.meta\.env|\bprocessEnv\(\)|\benv)\s*\??\.\s*([A-Z][A-Z0-9_]*)\b/gu;
const ENV_INDEX_RE = /(?:process\.env|import\.meta\.env|\bprocessEnv\(\)|\benv)\s*\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\]/gu;
/** The `} = process.env` that closes a destructuring of the environment; its `{` is found by destructuredEnv. */
const ENV_DESTRUCTURE_TAIL_RE = /\}\s*=\s*(?:process\.env\b|import\.meta\.env\b|processEnv\(\))/gu;
const ENV_CONST_RE = /["'`]([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_(?:URL|URI|ORIGIN|HOST|HOSTNAME|ENDPOINT|ADDR|ADDRESS|KEY|TOKEN|DSN|SECRET))["'`]/gu;
const IMPORT_RE = /(?:\bfrom|\bimport|\brequire)\s*(?:\(\s*)?["']([^"'\s]+)["']/gu;
/** import(x) or require(x) of a computed name could load any module: refused, so the import rule cannot be walked around. */
const COMPUTED_IMPORT_RE = /\b(?:import|require)\s*\(\s*(?!["'\s)])/u;
const NET_NAMED_RE = /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["'](?:node:)?net["']/u;
/** The characters a regular expression's `.` does not match: a `.*$` never runs past one. */
const LINE_TERMINATORS = ["\n", "\r", "\u2028", "\u2029"];
const hasLineTerminator = (s: string): boolean => LINE_TERMINATORS.some((c) => s.includes(c));
const isSpace = (c: string): boolean => c !== "" && c.trim() === "";
const isWordChar = (c: string): boolean => /^\w$/u.test(c);

/**
 * An allow-list line without its comment: from the first `#` that is not an issue number (`until=#13`) to
 * the end of the line. A comment never spans a line terminator.
 */
export function stripAllowComment(raw: string): string {
  const from = Math.max(...LINE_TERMINATORS.map((c) => raw.lastIndexOf(c))) + 1;
  for (let i = raw.indexOf("#", from); i !== -1; i = raw.indexOf("#", i + 1)) {
    if (!/\d/u.test(raw.charAt(i + 1))) return raw.slice(0, i);
  }
  return raw;
}

function parseOptions(rest: readonly string[], n: number): { scope: string[] | undefined; until: string | undefined } {
  let scope: string[] | undefined;
  let until: string | undefined;
  for (const r of rest) {
    if (r.startsWith("scope=") && scope === undefined) scope = r.slice(6).split(",").filter((p) => p !== "");
    else if (/^until=#\d+$/u.test(r) && until === undefined) until = r.slice(6);
    else throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: '${r}' is neither scope=<paths> nor until=#<issue>, or repeats one`);
  }
  return { scope, until };
}

function checkOptions(cls: string, scope: readonly string[] | undefined, until: string | undefined, n: number): void {
  if (cls === "pending" && until === undefined) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: a pending entry names the issue that removes it (until=#N)`);
  if (cls !== "pending" && until !== undefined) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: only a pending entry has until=`);
  if (cls === "mcp" && (scope === undefined || scope.length === 0)) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: an mcp entry is scoped to the example asks, wherever the site shows them; decision 4 (scope=…)`);
  if (scope?.length === 0) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: an empty scope`);
}

function parseAllowLine(raw: string, n: number): Entry | undefined {
  const line = stripAllowComment(raw).trim();
  if (line === "") return undefined;
  const [cls, spec, ...rest] = line.split(/\s+/u);
  if (cls === undefined || !(CLASSES as readonly string[]).includes(cls)) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: unknown class '${cls ?? ""}' (${CLASSES.join(", ")})`);
  const m = /^([a-z]+):(.+)$/u.exec(spec ?? "");
  if (m === null || !(KINDS as readonly string[]).includes(m[1] ?? "")) throw new Unjudgeable(`${ALLOW_FILE}:${String(n)}: '${spec ?? ""}' is not <kind>:<value> (${KINDS.join(", ")})`);
  const { scope, until } = parseOptions(rest, n);
  checkOptions(cls, scope, until, n);
  return { cls: cls as BackendClass, kind: m[1] as EntryKind, value: m[2] ?? "", scope, until, line: n };
}

export function parseAllow(text: string): Entry[] {
  const out = text.split("\n").flatMap((raw, i) => parseAllowLine(raw, i + 1) ?? []);
  if (out.length === 0) throw new Unjudgeable(`${ALLOW_FILE} lists nothing`);
  const seen = new Set<string>();
  for (const e of out) {
    const k = `${e.kind}:${e.value}`;
    if (seen.has(k)) throw new Unjudgeable(`${ALLOW_FILE}:${String(e.line)}: ${k} is listed twice`);
    seen.add(k);
  }
  return out;
}

/**
 * A code line without its trailing `// …` comment: a `//` after white space, followed by nothing or by white
 * space, cut with the white space before it. A `//` inside a URL (`https://…`) follows no white space and stays.
 */
export function cutTrailingComment(l: string): string {
  for (let k = l.indexOf("//"); k !== -1; k = l.indexOf("//", k + 1)) {
    const rest = l.slice(k + 2);
    const commentAfter = rest === "" || (isSpace(rest.charAt(0)) && !hasLineTerminator(rest.slice(1)));
    if (isSpace(l.charAt(k - 1)) && commentAfter) return l.slice(0, k).trimEnd();
  }
  return l;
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
    return cutTrailingComment(l);
  });
}

/** The name a destructuring item binds from the environment: `A`, `A: a` and `A = "x"` all read A. */
const destructuredName = (item: string): string => {
  const t = item.trim();
  const cut = t.search(/[:=]/u);
  return (cut === -1 ? t : t.slice(0, cut)).trimEnd();
};

/**
 * The names a line destructures from the environment (`const { A, B: b } = process.env`). The `{` is the
 * first one after the previous `}`, so the braces of an earlier object on the line are not read.
 */
export function destructuredEnv(l: string): string[] {
  const out: string[] = [];
  for (const m of l.matchAll(ENV_DESTRUCTURE_TAIL_RE)) {
    const close = m.index;
    const open = l.indexOf("{", l.lastIndexOf("}", close - 1) + 1);
    if (open === -1 || open > close) continue;
    for (const item of l.slice(open + 1, close).split(",")) out.push(destructuredName(item));
  }
  return out;
}

/** Every environment variable a code line names, in the order the gate reports them. */
export function envNames(l: string): Set<string> {
  const names = new Set<string>();
  const reads = [...l.matchAll(ENV_DOT_RE), ...l.matchAll(ENV_INDEX_RE)].sort((a, b) => a.index - b.index);
  for (const m of reads) names.add(m[1] ?? "");
  for (const m of l.matchAll(ENV_CONST_RE)) names.add(m[1] ?? "");
  for (const k of destructuredEnv(l)) names.add(k);
  names.delete("");
  return names;
}

/** The name an import item binds from its module: `type A as B` imports A. */
export function importedName(item: string): string {
  const t = item.trim().replace(/^type\s+/u, "");
  const as = /\sas\s/u.exec(t);
  return as === null ? t : t.slice(0, as.index).trimEnd();
}

/** A line importing node:net's address helpers and nothing else from it. */
export function netHelpersOnly(l: string): boolean {
  const names = NET_NAMED_RE.exec(l)?.[1]?.split(",").map(importedName).filter((s) => s !== "");
  return names !== undefined && names.length > 0 && names.every((s) => NET_HELPERS.has(s));
}

/** What follows `ENV` and white space on a Dockerfile line, or undefined when it is no ENV line. */
export function envBody(l: string): string | undefined {
  if (!l.startsWith("ENV") || !isSpace(l.charAt(3))) return undefined;
  const rest = l.slice(3);
  const body = rest.trimStart() === "" ? rest.slice(-1) : rest.trimStart();
  return hasLineTerminator(body) ? undefined : body;
}

/** The keys an ENV line sets: each `KEY=`, or the first word of the legacy `ENV KEY value` form. */
export function envKeys(body: string): string[] {
  const keys: string[] = [];
  for (const piece of body.split("=").slice(0, -1)) {
    let j = piece.length;
    while (j > 0 && isWordChar(piece.charAt(j - 1))) j--;
    const key = piece.slice(j).replace(/^\d+/u, "");
    if (key !== "") keys.push(key);
  }
  return keys.length > 0 ? keys : [body.split(/\s+/u)[0] ?? ""];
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

const ONLY_API = "the site reaches viafrei-api only (and viafrei-mcp for the example asks, wherever the site shows them; decision 4)";

/** One sweep over the code and the configuration: the problems it found and the allow-list entries it used. */
class Sweep {
  readonly used = new Set<Entry>();
  readonly problems: string[] = [];
  readonly entries: readonly Entry[];

  constructor(entries: readonly Entry[]) {
    this.entries = entries;
  }

  byKind(k: EntryKind): Entry[] {
    return this.entries.filter((e) => e.kind === k);
  }

  fail(where: string, what: string): void {
    this.problems.push(`  ✗ ${where}: ${what}`);
  }

  findHost(host: string): Entry | undefined {
    return this.byKind("host").find((e) => hostMatches(e.value, host));
  }

  judgeEnv(name: string, where: string, file: string | undefined): void {
    const e = this.byKind("env").find((x) => x.value === name);
    if (e === undefined) { this.fail(where, `the environment variable ${name} is not in ${ALLOW_FILE}: ${ONLY_API}`); return; }
    this.used.add(e);
    if (file !== undefined && !inScope(e, file)) this.fail(where, `${name} is viafrei-mcp's address, read outside the example asks, wherever the site shows them; decision 4 (its scope in ${ALLOW_FILE})`);
  }

  judgeHost(host: string, where: string, file: string | undefined): void {
    const e = this.findHost(host);
    if (e === undefined) { this.fail(where, `the host ${host} is not in ${ALLOW_FILE}: ${ONLY_API}`); return; }
    this.used.add(e);
    if (file !== undefined && !inScope(e, file)) this.fail(where, `${host} is viafrei-mcp, named outside the example asks, wherever the site shows them; decision 4 (its scope in ${ALLOW_FILE})`);
  }

  /** A URL in the code: judged in a file that makes a call or when its host is internal; else a printed link. */
  judgeUrl(host: string, path: string, where: string, file: string, calls: boolean): void {
    if (NAMESPACE_RE.test(`${host}${path}`)) return;
    if (calls || isInternalHost(host)) { this.judgeHost(host, where, file); return; }
    const e = this.findHost(host);
    if (e !== undefined) this.used.add(e);
  }

  /** A listed module is judged by its scope alone; node:net passes for its address helpers alone. */
  judgeImport(spec: string, l: string, where: string, file: string): void {
    if (!NETWORK_MODULES.has(normModule(spec))) return;
    const e = this.byKind("module").find((x) => normModule(x.value) === normModule(spec));
    if (e !== undefined) {
      this.used.add(e);
      if (!inScope(e, file)) this.fail(where, `${spec} is imported outside its scope in ${ALLOW_FILE}`);
      return;
    }
    if (normModule(spec) === "net" && netHelpersOnly(l)) return;
    this.fail(where, `the network module ${spec} is not in ${ALLOW_FILE}: the site opens no connection but to viafrei-api (and viafrei-mcp for the example asks, wherever the site shows them; decision 4)`);
  }

  judgeCodeLine(l: string, where: string, file: string, calls: boolean): void {
    for (const n of envNames(l)) this.judgeEnv(n, where, file);
    for (const m of l.matchAll(URL_RE)) this.judgeUrl(m[1] ?? "", m[2] ?? "", where, file, calls);
    if (COMPUTED_IMPORT_RE.test(l)) this.fail(where, "an import or require of a computed name: the gate cannot tell which module it loads; name the module");
    for (const m of l.matchAll(IMPORT_RE)) this.judgeImport(m[1] ?? "", l, where, file);
  }

  judgeFields(file: string, lines: readonly string[]): void {
    const whole = lines.join("\n");
    for (const e of this.byKind("field")) {
      const re = new RegExp(String.raw`\b${e.value}\b`, "u");
      if (!re.test(whole)) continue;
      this.used.add(e);
      if (inScope(e, file)) continue;
      const at = lines.findIndex((l) => re.test(l));
      this.fail(`${file}:${String(at + 1)}`, `${e.value} carries viafrei-mcp's address and is used outside the example asks, wherever the site shows them; decision 4 (its scope in ${ALLOW_FILE})`);
    }
  }

  judgeCode(file: string, text: string): void {
    const lines = codeLines(text);
    const calls = lines.some((l) => CALL_RE.test(l));
    lines.forEach((l, i) => {
      if (l !== "") this.judgeCodeLine(l, `${file}:${String(i + 1)}`, file, calls);
    });
    this.judgeFields(file, lines);
  }

  judgeComposeLine(section: string, text: string, where: string): void {
    if (section === "environment") {
      const kv = /^ {6}(?:- )?([A-Za-z_]\w*)\s*[:=]/u.exec(text);
      if (kv !== null) this.judgeEnv(kv[1] ?? "", where, undefined);
    } else if (section === "depends_on") {
      const dep = /^ {6}(?:- )?([A-Za-z0-9_-]+)/u.exec(text);
      if (dep !== null) this.judgeHost(dep[1] ?? "", where, undefined);
    }
  }

  judgeCompose(web: readonly { readonly line: number; readonly text: string }[]): void {
    let section = "";
    for (const { line, text } of web) {
      const where = `docker-compose.yml:${String(line)}`;
      const t = text.trim();
      if (t === "" || t.startsWith("#")) continue;
      const top = /^ {4}([a-z_]+):/u.exec(text);
      if (top === null) this.judgeComposeLine(section, text, where);
      else section = top[1] ?? "";
      for (const m of t.matchAll(URL_RE)) this.judgeHost(m[1] ?? "", where, undefined);
    }
  }

  judgeDockerfile(text: string): void {
    // docker reads a CRLF Dockerfile too, so a line's \r is no part of it
    text.split(/\r?\n/u).forEach((l, i) => {
      const where = `Dockerfile:${String(i + 1)}`;
      const body = envBody(l);
      if (body !== undefined) for (const k of envKeys(body)) this.judgeEnv(k, where, undefined);
      if (/^(?:ENV|HEALTHCHECK|CMD|ENTRYPOINT)\b/u.test(l)) for (const m of l.matchAll(URL_RE)) this.judgeHost(m[1] ?? "", where, undefined);
    });
  }

  /** An entry nothing used is stale. */
  judgeStale(): void {
    for (const e of this.entries) {
      if (!this.used.has(e)) this.fail(`${ALLOW_FILE}:${String(e.line)}`, `${e.cls} ${e.kind}:${e.value} is stale: nothing in the code or the configuration uses it any more; remove the line`);
    }
  }
}

const couldNot = (why: string): Verdict => ({ code: 2, lines: [`✗ backends: could not check — ${why}`] });

function readAllow(root: string): Entry[] | Verdict {
  const allow = join(root, ALLOW_FILE);
  if (!existsSync(allow)) return couldNot(`no ${ALLOW_FILE}`);
  try {
    return parseAllow(readFileSync(allow, "utf8"));
  } catch (e) {
    if (e instanceof Unjudgeable) return couldNot(e.message);
    throw e;
  }
}

function runtimeFiles(root: string): string[] {
  const files: string[] = [];
  for (const d of CODE_DIRS) walk(join(root, d), files);
  for (const f of CODE_FILES) if (existsSync(join(root, f))) files.push(join(root, f));
  return files;
}

function verdict(entries: readonly Entry[], fileCount: number, problems: readonly string[]): Verdict {
  if (problems.length > 0) return { code: 1, lines: [...problems, `✗ backends: ${String(problems.length)} problem(s)`] };
  const pending = entries.filter((e) => e.cls === "pending");
  const issues = [...new Set(pending.map((e) => e.until))].join(", ");
  const left = pending.length === 0 ? "no pending entry left" : `${String(pending.length)} pending entr${pending.length === 1 ? "y" : "ies"} still to remove (${issues})`;
  return { code: 0, lines: [`✓ backends — ${String(fileCount)} runtime file(s), the web service and the Dockerfile name no backend but viafrei-api (and viafrei-mcp for the example asks, wherever the site shows them; decision 4); ${left}`] };
}

export function checkBackends(root: string): Verdict {
  const entries = readAllow(root);
  if (!Array.isArray(entries)) return entries;

  // --- 1. the runtime code ---------------------------------------------------------------------------
  const files = runtimeFiles(root);
  if (files.length < MIN_CODE_FILES) return couldNot(`found only ${String(files.length)} runtime file(s); a sweep over nothing would pass`);
  const sweep = new Sweep(entries);
  for (const abs of files) sweep.judgeCode(relative(root, abs).replaceAll("\\", "/"), readFileSync(abs, "utf8"));

  // --- 2. the configuration ----------------------------------------------------------------------------
  const compose = join(root, "docker-compose.yml");
  if (!existsSync(compose)) return couldNot("no docker-compose.yml");
  const web = composeService(readFileSync(compose, "utf8"), "web");
  if (web.length === 0) return couldNot("docker-compose.yml has no 'web' service");
  sweep.judgeCompose(web);
  const dockerfile = join(root, "Dockerfile");
  if (!existsSync(dockerfile)) return couldNot("no Dockerfile");
  sweep.judgeDockerfile(readFileSync(dockerfile, "utf8"));

  // --- 3. the allow list holds nothing stale -----------------------------------------------------------
  sweep.judgeStale();
  return verdict(entries, files.length, sweep.problems);
}

/** The CLI: judges `root`, prints the verdict (a pass to stdout, anything else to stderr), returns the exit code. */
export function main(root: string): number {
  const v = checkBackends(root);
  for (const l of v.lines) (v.code === 0 ? console.log : console.error)(l);
  return v.code;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.env["BACKENDS_ROOT"] ?? join(fileURLToPath(new URL(".", import.meta.url)), "..")));
}
