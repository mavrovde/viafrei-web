// scripts/check-docs.mjs: every link, heading, file and npm script the documents name exists, and every ViaFrei project they
// name is public. Exit 0: right. 1: something is not. Plain JavaScript without a dependency, because the first job of
// CI runs it with the runner"s own Node, also for a pull request that changes prose alone.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PROJECTS = ["viafrei-api", "viafrei-database", "viafrei-mcp", "viafrei-status", "viafrei-translator", "viafrei-web"];
/** The image images.pin carries files from. */
const NAMES = [...PROJECTS, "viafrei-app"];
const FENCE = /^```[\s\S]*?^```/gm;
/** Where a link may stand: Markdown, with or without a title; HTML; the definition of a reference. */
const LINKS = [/\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g, /<[a-z]+\b[^>]*?\s(?:href|src)=["']([^"']+)["']/gi, /^ {0,3}\[[^\]]+\]:\s+<?([^\s>]+)/gm];
/** A script that a command starts, in a block of code or between backticks. */
const SCRIPT = /(?:^|[\s`;|&(])(?:(?:bash|sh|node|python3)\s+(?:-\S+\s+)*(?:\.\/)?|\.\/)([\w.-]+\/[\w./-]*\w)/gm;
/** A project, in an address, a short form or its bare name. */
const PROJECT = /mavrovde(?:\/|%2F)([\w.-]*\w)|\b(viafrei-[a-z][\w-]*\w)|\b(viafrei)#\d/gi;

const slug = (heading) =>
  heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_\- ]/gu, "")
    .replaceAll(" ", "-");

/** The anchors GitHub gives a document; a repeated heading gets -1, -2 and so on. */
function anchors(text) {
  const seen = new Map();
  const out = new Set();
  for (const [, heading] of text.replace(FENCE, "").matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const s = slug(heading);
    const n = seen.get(s) ?? 0;
    seen.set(s, n + 1);
    out.add(n ? `${s}-${n}` : s);
  }
  for (const [, id] of text.matchAll(/<[a-z]+\b[^>]*?\s(?:id|name)=["']([^"']+)["']/gi)) out.add(id);
  return out;
}

/**
 * One line per finding; an empty list means the documents are right.
 * @param {ReadonlyMap<string, string>} files every tracked path, a document with its text
 * @param {readonly string[]} scripts the npm scripts that exist
 * @returns {string[]}
 */
export function judgeDocs(files, scripts) {
  const out = [];
  const dirs = new Set();
  for (const f of files.keys()) {
    const parts = f.split("/");
    for (let n = 1; n < parts.length; n++) dirs.add(parts.slice(0, n).join("/"));
  }
  for (const [doc, text] of files) {
    if (!doc.endsWith(".md")) continue;
    const say = (what) => out.push(`${doc}: ${what}`);
    for (const name of new Set([...text.matchAll(PROJECT)].map((m) => (m[1] ?? m[2] ?? m[3]).toLowerCase().replace(/(\.wiki)?\.git$/, "")))) {
      if (!NAMES.includes(name) && !/^viafrei-icon(-\d+)?$/.test(name)) say(`a project that is not public: ${name}`);
    }
    if (doc.endsWith("CHANGELOG.md")) continue; // history: its files may be gone
    const prose = text.replace(FENCE, "");
    for (const [, url] of LINKS.flatMap((one) => [...prose.matchAll(one)])) {
      if (/^[a-z]+:/.test(url)) continue;
      const [path, anchor] = url.split("#");
      const at = path ? new URL(path, `file:///${doc}`).pathname.slice(1).replace(/\/$/, "") : doc;
      if (!files.has(at) && !dirs.has(at)) say(`no file for the link ${url}`);
      else if (anchor && files.has(at) && !anchors(files.get(at)).has(decodeURIComponent(anchor))) say(`no heading for the link ${url}`);
    }
    // A path counts as one of this repository when its first folder is; it may start at the document's own. What a build
    // writes (dist) is not tracked.
    const beside = doc.includes("/") ? doc.slice(0, doc.lastIndexOf("/") + 1) : "";
    for (const [, path] of prose.matchAll(/`([\w.-]+\/[\w./-]*)`/g)) {
      const at = path.replace(/\/$/, "");
      if (!dirs.has(at.split("/")[0]) || at.split("/").includes("dist")) continue;
      if (![at, beside + at].some((f) => files.has(f) || dirs.has(f))) say(`no file ${path}`);
    }
    const code = [...text.matchAll(FENCE), ...prose.matchAll(/`[^`\n]+`/g)].map((m) => m[0]).join("\n");
    for (const [, path] of code.matchAll(SCRIPT)) {
      if (dirs.has(path.split("/")[0]) && !path.split("/").includes("dist") && ![path, beside + path].some((f) => files.has(f))) say(`no script ${path}`);
    }
    for (const [, name] of text.matchAll(/npm run ([\w:-]+)/g)) {
      if (!scripts.includes(name)) say(`no script ${name}`);
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const read = (p) => readFileSync(`${root}/${p}`, "utf8");
  const paths = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).trim().split("\n");
  const files = new Map(paths.map((p) => [p, p.endsWith(".md") ? read(p) : ""]));
  const found = judgeDocs(files, Object.keys(JSON.parse(read("package.json")).scripts));
  for (const line of found) console.error(line);
  const docs = paths.filter((p) => p.endsWith(".md")).length;
  if (docs < 5) throw new Error(`only ${docs} documents found`);
  console.log(`check-docs: ${docs} documents, ${found.length} faults`);
  process.exitCode = found.length > 0 ? 1 : 0;
}
