// scripts/check-docs.mjs: every link, heading, file and npm script the documents name exists, and every ViaFrei project they
// name is public. Exit 0: right. 1: something is not. Plain JavaScript without a dependency, because the first job of
// CI runs it with the runner's own Node, also for a pull request that changes prose alone.
//   git ls-files | node scripts/check-docs.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PROJECTS = ["viafrei-api", "viafrei-database", "viafrei-mcp", "viafrei-status", "viafrei-translator", "viafrei-web"];
/** The app the site was served from before, which the changelog names. */
const NAMES = new Set([...PROJECTS, "viafrei-app"]);
const FENCE = /^```[\s\S]*?^```/gm;
/** Where a link may stand: Markdown, with or without a title; HTML; the definition of a reference. */
const LINKS = [/\]\(\s*<?([^)\s>]+)/g, /<[a-z][^<>]*\s(?:href|src)=["']([^"'<>]+)["']/gi, /^ {0,3}\[[^[\]]+\]:\s+<?([^\s>]+)/gm];
/** A script that a command starts, in a block of code or between backticks: by its interpreter, or by its own path. */
const SCRIPTS = [/(?:^|[\s`;|&(])(?:bash|sh|node|python3)\s+(?:-\S+\s+)*([\w.-]+\/[\w./-]*\w)/gm, /(?:^|[\s`;|&(])\.\/([\w.-]+\/[\w./-]*\w)/gm];
/** A project, in an address, a short form or its bare name. */
const PROJECT = /mavrovde(?:\/|%2F)([\w.-]*\w)|\b(viafrei-[a-z][\w-]*\w)|\b(viafrei)#\d/gi;

const slug = (heading) =>
  heading
    .replace(/\[([^[\]]*)\]\([^()]*\)/g, "$1")
    .replace(/[`*]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_\- ]/gu, "")
    .replaceAll(" ", "-");

/** The anchors GitHub gives a document; a repeated heading gets -1, -2 and so on. */
function anchors(text) {
  const seen = new Map();
  const out = new Set();
  for (const [, heading] of text.replace(FENCE, "").matchAll(/^#{1,6}[ \t]+(\S.*)$/gm)) {
    const words = heading.trim().split(" ");
    if (/^#+$/.test(words.at(-1))) words.pop(); // a closed heading: ## Title ##
    const s = slug(words.join(" "));
    const n = seen.get(s) ?? 0;
    seen.set(s, n + 1);
    out.add(n ? `${s}-${n}` : s);
  }
  for (const [, id] of text.matchAll(/<[a-z][^<>]*\s(?:id|name)=["']([^"'<>]+)["']/gi)) out.add(id);
  return out;
}

const all = (text, patterns) => patterns.flatMap((one) => [...text.matchAll(one)].map((m) => m[1]));

/** Every folder that holds a tracked file. */
function folders(files) {
  const dirs = new Set();
  for (const f of files.keys()) {
    const parts = f.split("/");
    for (let n = 1; n < parts.length; n++) dirs.add(parts.slice(0, n).join("/"));
  }
  return dirs;
}

function privateNames(text) {
  const names = [...text.matchAll(PROJECT)].map((m) => (m[1] ?? m[2] ?? m[3]).toLowerCase().replace(/(\.wiki)?\.git$/, ""));
  return [...new Set(names)].filter((n) => !NAMES.has(n) && !/^viafrei-icon(-\d+)?$/.test(n)).map((n) => `a project that is not public: ${n}`);
}

/** What is wrong with a link of `doc`; an empty list when nothing is. */
function deadLink(url, doc, files, dirs) {
  if (/^[a-z]+:/.test(url)) return [];
  const [path, anchor] = url.split("#");
  const at = path ? new URL(path, `file:///${doc}`).pathname.slice(1).replace(/\/$/, "") : doc;
  if (!files.has(at)) return dirs.has(at) ? [] : [`no file for the link ${url}`];
  return !anchor || anchors(files.get(at)).has(decodeURIComponent(anchor)) ? [] : [`no heading for the link ${url}`];
}

/**
 * The paths that are not there. A path counts as one of this repository when its first folder is; it may start at the
 * document's own (`beside`). What a build writes (dist) is not tracked.
 */
function missing(paths, beside, dirs, there) {
  return paths.filter((path) => {
    const at = path.replace(/\/$/, "");
    const parts = at.split("/");
    return dirs.has(parts[0]) && !parts.includes("dist") && !there(at) && !there(beside + at);
  });
}

function judgeDoc(doc, files, dirs, scripts) {
  const text = files.get(doc);
  const names = privateNames(text);
  if (doc.endsWith("CHANGELOG.md")) return names; // history: its files may be gone
  const prose = text.replace(FENCE, "");
  const beside = doc.slice(0, doc.lastIndexOf("/") + 1);
  const code = [...text.matchAll(FENCE), ...prose.matchAll(/`[^`\n]+`/g)].map((m) => m[0]).join("\n");
  const isFile = (f) => files.has(f);
  return [
    ...names,
    ...all(prose, LINKS).flatMap((url) => deadLink(url, doc, files, dirs)),
    ...missing(all(prose, [/`([\w.-]+\/[\w./-]*)`/g]), beside, dirs, (f) => isFile(f) || dirs.has(f)).map((f) => `no file ${f}`),
    ...missing(all(code, SCRIPTS), beside, dirs, isFile).map((f) => `no script ${f}`),
    ...all(text, [/npm run ([\w:-]+)/g]).filter((n) => !scripts.includes(n)).map((n) => `no script ${n}`),
  ];
}

/**
 * One line per finding; an empty list means the documents are right.
 * @param {ReadonlyMap<string, string>} files every tracked path, a document with its text
 * @param {readonly string[]} scripts the npm scripts that exist
 * @returns {string[]}
 */
export function judgeDocs(files, scripts) {
  const dirs = folders(files);
  const docs = [...files.keys()].filter((f) => f.endsWith(".md"));
  return docs.flatMap((doc) => judgeDoc(doc, files, dirs, scripts).map((what) => `${doc}: ${what}`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const read = (p) => readFileSync(`${root}/${p}`, "utf8");
  const paths = readFileSync(0, "utf8").trim().split("\n");
  const files = new Map(paths.map((p) => [p, p.endsWith(".md") ? read(p) : ""]));
  const found = judgeDocs(files, Object.keys(JSON.parse(read("package.json")).scripts));
  for (const line of found) console.error(line);
  const docs = paths.filter((p) => p.endsWith(".md")).length;
  if (docs < 5) throw new Error(`only ${docs} documents found`);
  console.log(`check-docs: ${docs} documents, ${found.length} faults`);
  process.exitCode = found.length > 0 ? 1 : 0;
}
