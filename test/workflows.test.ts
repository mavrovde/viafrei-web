/**
 * The workflows hold to what this repository promises about them (viafrei-web#2; the claims
 * viafrei-database's test/workflows.test.ts holds, for the ones that apply here).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { REQUIRED_JOBS } from "../scripts/ci-gate.js";
import { REPO } from "./helpers.js";

const WF = join(REPO, ".github/workflows");
const files = readdirSync(WF).filter((f) => f.endsWith(".yml")).sort();
const text = (f: string): string => readFileSync(join(WF, f), "utf8");
const read = (p: string): string => readFileSync(join(REPO, p), "utf8");
/** One job of a workflow, from its `  <id>:` line to the next job's (or the end of the file). */
const job = (t: string, id: string): string => {
  const m = new RegExp(`^ {2}${id}:\n((?: {4}.*\n|\n)*)`, "mu").exec(t);
  return m?.[1] ?? "";
};

/** The action pins of viafrei-database main (a92153a) and viafrei-api main (23b3f24), newest where they differ;
 *  actions/cache is this repository's own, v6.1.0 (55cc834), as no sibling keeps a cache by it. */
const SIBLING_PINS: Record<string, string> = {
  "actions/attest-build-provenance": "4d101475d8b20a2381f78447822ac1eab6504dd8",
  "actions/cache": "55cc8345863c7cc4c66a329aec7e433d2d1c52a9",
  "actions/checkout": "3d3c42e5aac5ba805825da76410c181273ba90b1",
  "actions/dependency-review-action": "bbc44d14a204704ccc493733616cd1e93a0321ec",
  "actions/download-artifact": "9000827ccba6bdab643e8b6fd33ac0654aef8333",
  "actions/setup-node": "949feb2413d6458794dcd2491c4babbbce0c15c1",
  "actions/upload-artifact": "cf430e030ddbb5b0abf93d22962f4752f3646cd9",
  "anchore/sbom-action": "dfcb83b97731532d72be422cbc51ee64adb6fd56",
  "docker/build-push-action": "c3c9e263c25d99ce0380d002d59b67737d91b0dc",
  "docker/login-action": "8aa5831fb8d48d8f76594c7ddde61ae58019f550",
  "docker/setup-buildx-action": "f87e5991a6d7451dcb8d9637bfbc97413f497069",
  // v4.39.5, newer than the sibling pins at v4.39.3.
  "github/codeql-action/analyze": "915412ff23e8b7659517e607487dbeae018f2934",
  "github/codeql-action/init": "915412ff23e8b7659517e607487dbeae018f2934",
  "github/codeql-action/upload-sarif": "915412ff23e8b7659517e607487dbeae018f2934",
  "googleapis/release-please-action": "45996ed1f6d02564a971a2fa1b5860e934307cf7",
  "sigstore/cosign-installer": "881c63bd87e38389154debd8331404ce7ca8a3ab",
  // v8.5.1, the commit of the upstream tag v8.5.1, newer than viafrei-api main's v8.4.0 (4d1dc0c…).
  "SonarSource/sonarqube-scan-action": "70bad232163b09d998ea0707ee80c0ec80798c16",
};

/** A GitHub Actions expression value, as far as the job conditions here use them. */
type ExprValue = string | boolean | null;

/**
 * Evaluates a job's `if:` the way the runner does, for the operators and functions the workflows
 * here use (`!`, `&&`, `||`, `==`, `!=`, parentheses, quoted strings, `cancelled()`,
 * `startsWith()`). `==` compares like GitHub: strings ignoring case, other equal types exactly, mixed types as numbers. A context
 * path missing from `ctx` throws, so a renamed input or variable cannot pass unnoticed.
 */
const evalExpr = (src: string, ctx: Record<string, ExprValue>): ExprValue => {
  const toks = src.trim().replace(/^\$\{\{([\s\S]*)\}\}$/u, "$1").match(/'[^']*'|&&|\|\||==|!=|!|\(|\)|,|[\w.-]+/gu) ?? [];
  let i = 0;
  const truthy = (v: ExprValue): boolean => v !== null && v !== false && v !== "";
  const num = (v: ExprValue): number => (v === null ? 0 : typeof v === "boolean" ? Number(v) : v.trim() === "" ? 0 : Number(v));
  // GitHub ignores case when it compares two strings
  const eq = (a: ExprValue, b: ExprValue): boolean => {
    if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
    return typeof a === typeof b ? a === b : num(a) === num(b);
  };
  const next = (): string => {
    const t = toks[i++];
    if (t === undefined) throw new Error(`the expression ends early: ${src}`);
    return t;
  };
  function primary(): ExprValue {
    const t = next();
    if (t === "(") {
      const v = or();
      if (next() !== ")") throw new Error(`no closing parenthesis: ${src}`);
      return v;
    }
    if (t === "!") return !truthy(primary());
    if (t.startsWith("'")) return t.slice(1, -1);
    if (t === "true" || t === "false") return t === "true";
    if (t === "null") return null;
    if (toks[i] === "(") {
      i++;
      const args: ExprValue[] = [];
      while (toks[i] !== ")") {
        args.push(or());
        if (toks[i] === ",") i++;
      }
      i++;
      if (t === "cancelled") return false;
      if (t === "always") return true;
      if (t === "startsWith") return String(args[0] ?? "").toLowerCase().startsWith(String(args[1] ?? "").toLowerCase());
      throw new Error(`unknown function ${t}`);
    }
    if (!(t in ctx)) throw new Error(`unknown context ${t} in ${src}`);
    return ctx[t] ?? null;
  }
  function cmp(): ExprValue {
    let v = primary();
    while (toks[i] === "==" || toks[i] === "!=") {
      const op = next();
      const w = primary();
      v = op === "==" ? eq(v, w) : !eq(v, w);
    }
    return v;
  }
  function and(): ExprValue {
    let v = cmp();
    while (toks[i] === "&&") {
      i++;
      const w = cmp();
      v = truthy(v) ? w : v;
    }
    return v;
  }
  function or(): ExprValue {
    let v = and();
    while (toks[i] === "||") {
      i++;
      const w = and();
      v = truthy(v) ? v : w;
    }
    return v;
  }
  const v = or();
  if (i !== toks.length) throw new Error(`unread tokens after ${toks.slice(0, i).join(" ")}: ${src}`);
  return v;
};

/** A job's `if:`, one line or folded (`if: >-`), or "" when it has none (a default success()). */
const jobIf = (jobText: string): string => {
  const folded = /^ {4}if: >-\n((?: {6}.*\n)+)/mu.exec(jobText);
  if (folded) return (folded[1] ?? "").split("\n").map((l) => l.trim()).join(" ").trim();
  return /^ {4}if: (.*)$/mu.exec(jobText)?.[1]?.trim() ?? "";
};

/** A named step's own shell text, dedented, from its `run:` (a block or one line). */
const stepScript = (t: string, name: string): string => {
  const lines = t.split("\n");
  const at = lines.findIndex((l) => l.includes(`- name: ${name}`));
  const run = lines.findIndex((l, i) => i > at && /^\s+run: /u.test(l));
  expect(at, name).toBeGreaterThanOrEqual(0);
  const one = /^\s+run: (?!\|)(.*)$/u.exec(lines[run] ?? "")?.[1];
  if (one !== undefined) return one;
  const indent = (lines[run + 1] ?? "").search(/\S/u);
  const body: string[] = [];
  for (const l of lines.slice(run + 1)) {
    if (l.trim() !== "" && l.search(/\S/u) < indent) break;
    body.push(l.slice(indent));
  }
  return body.join("\n");
};

/** The exit code and GITHUB_OUTPUT of a step's text under the shell GitHub runs a step with. */
const runStep = (script: string, env: Record<string, string>): { status: number; out: string } => {
  const dir = mkdtempSync(join(tmpdir(), "wf-step-"));
  try {
    writeFileSync(join(dir, "step.sh"), script);
    writeFileSync(join(dir, "out"), "");
    const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", join(dir, "step.sh")], { env: { PATH: process.env["PATH"] ?? "", GITHUB_OUTPUT: join(dir, "out"), ...env }, stdio: "pipe" });
    return { status: r.status ?? -1, out: readFileSync(join(dir, "out"), "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/** A job's `if:` without the YAML quotes. */
const condOf = (t: string, id: string): string => jobIf(job(t, id)).replace(/^"(.*)"$/u, "$1");

/** The one step that installs the browser, for every job that opens a page. */
const CHROMIUM = ".github/actions/chromium/action.yml";

/** The workflows of the night: every page and every mutant (scripts/night.sh, docs/nights.md). */
const NIGHTS = files.filter((f) => f.endsWith("-nightly.yml"));

describe("the workflows", () => {
  it("are the eight this repository runs", () => {
    expect(files).toEqual(["ci.yml", "mutation-nightly.yml", "pages-nightly.yml", "pictures.yml", "pre-release.yml", "release-please.yml", "release.yml", "security.yml"]);
  });

  it("pin every action by a full commit sha, with its version beside it, and the sha the siblings pin", () => {
    let n = 0;
    for (const [f, t] of [...files.map((x) => [x, text(x)] as const), [CHROMIUM, read(CHROMIUM)] as const]) {
      for (const line of t.split("\n")) {
        const m = /^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/u.exec(line);
        // the repository's own step, of the same commit
        if (m === null || m[1] === `./${dirname(CHROMIUM)}`) continue;
        n++;
        const [action, sha] = (m[1] ?? "").split("@");
        expect(sha, `${f}: ${line.trim()}`).toMatch(/^[0-9a-f]{40}$/u);
        expect(m[2], `${f}: ${line.trim()} names no version`).toMatch(/^ # v\d+(\.\d+)*$/u);
        expect(SIBLING_PINS[action ?? ""], `${f}: ${action ?? ""} is pinned by no sibling`).toBe(sha);
      }
    }
    expect(n).toBeGreaterThan(30);
  });

  it("run on the Node of the image", () => {
    const docker = /^FROM (?:--platform=\S+ )?mirror\.gcr\.io\/library\/node:(\d+\.\d+\.\d+)-/mu.exec(read("Dockerfile"))?.[1];
    expect(docker).toMatch(/^\d+\.\d+\.\d+$/u);
    const seen = files.flatMap((f) => [...text(f).matchAll(/(?:node-version|NODE_VERSION):\s*(?!\$\{)(\S+)/gu)].map((m) => `${f} ${m[1] ?? ""}`));
    expect(seen.length).toBeGreaterThan(3);
    for (const s of seen) expect(s.split(" ")[1], s).toBe(docker);
  });

  it("run every third-party image by digest (the ones CONTRIBUTING.md says are bumped by hand)", () => {
    const sources = files.map((f) => `.github/workflows/${f}`).concat(["Dockerfile", "docker-compose.yml", "scripts/zap-scan.sh"]);
    const all = sources.map((p) => read(p)).join("\n");
    // every mirror.gcr.io reference of these three images, each pinned by digest (trivy's database, also
    // read from mirror.gcr.io, is data trivy fetches by its own tag, not an image run)
    const pinned = ["zaproxy/zap-stable", "postgis/postgis", "moby/buildkit"];
    const refs = [...all.matchAll(/(?:^|[\s="])(mirror\.gcr\.io\/([\w.-]+\/[\w.-]+)(?::[\w.-]+)?)(@sha256:[0-9a-f]{64})?/gmu)].filter((r) => pinned.includes(r[2] ?? ""));
    for (const r of refs) expect(r[3], `${r[1] ?? ""} is not pinned by digest`).toBeDefined();
    for (const repo of pinned) expect(refs.some((r) => r[2] === repo), `${repo} is used nowhere`).toBe(true);
    const from = [...read("Dockerfile").matchAll(/^FROM (?:--platform=\S+ )?(\S+)/gmu)].map((m) => m[1] ?? "");
    expect(from.length).toBe(3); // the default carry stage (viafrei-web#36), the build, the runtime
    expect(new Set(from).size, "every stage is the one pinned node").toBe(1);
    for (const f of from) expect(f).toMatch(/^mirror\.gcr\.io\/library\/node:[\w.-]+@sha256:[0-9a-f]{64}$/u);
    // The build stage runs natively, so a laptop of another platform builds it without emulation.
    expect(read("Dockerfile")).toMatch(/^FROM --platform=\$BUILDPLATFORM mirror\.gcr\.io\/library\/node:\S+ AS build$/mu);
  });

  it("pull no image from Docker Hub: every image of a workflow, script, compose file or Dockerfile names mirror.gcr.io, ghcr.io or mcr.microsoft.com", () => {
    const sources = execFileSync("git", ["ls-files", "--", ".github/workflows", "scripts", "Dockerfile*", "*compose*.yml", "*compose*.yaml"], { encoding: "utf8" })
      .split("\n")
      .filter((p) => /\.(ya?ml|sh|mjs|js|ts)$|(^|\/)Dockerfile[^/]*$/u.test(p) && !/\.test\./u.test(p));
    expect(sources.length).toBeGreaterThan(10);
    const allowed = /^(?:mirror\.gcr\.io|ghcr\.io|mcr\.microsoft\.com)\//u;
    // a reference is a FROM, an image: or image= value, a NAME=... assignment pinned by digest, or anything pinned by digest
    const shapes = [
      /^FROM (?:--platform=\S+ )?(\S+)/gmu,
      /^[ \t]*image:[ \t]*["']?([^\s"']+)/gmu,
      /\bimage=([^\s"',]+)/gu,
      /(?:^|[\s="'(])([\w.-]+(?:\/[\w.-]+)+(?::[\w.-]+)?@sha256:[0-9a-f]{64})/gmu,
      /(?:^|[\s="'(])([\w.-]+(?::[\w.-]+)?@sha256:[0-9a-f]{64})/gmu,
    ];
    // built here (viafrei-web:…), a stage name, or a value the job or script fills in
    const local = /^(?:\$|viafrei-web[:@]|[a-z][\w-]*$)/u;
    let seen = 0;
    for (const p of sources) {
      const t = read(p);
      for (const re of shapes) {
        for (const m of t.matchAll(re)) {
          const ref = m[1] ?? "";
          if (local.test(ref)) continue;
          seen++;
          expect(ref, `${p}: ${ref} is pulled from Docker Hub`).toMatch(allowed);
        }
      }
    }
    expect(seen, "no image reference was read at all").toBeGreaterThan(8);
    expect(sources.map((p) => read(p)).join("\n")).not.toContain("docker.io/");
  });

  it("install actionlint, trivy and gitleaks from their GitHub release, each pinned by version and sha256, never from Docker Hub", () => {
    const tool = read("scripts/ci-tool.sh");
    const pins = [...tool.matchAll(/^ {2}(\w+)\)\n {4}repo="([\w.-]+\/[\w.-]+)"; version="([\d.]+)"\n {4}asset="([^"]+)"\n {4}sha256="([0-9a-f]{64})"$/gmu)];
    expect(pins.map((p) => p[1])).toEqual(["actionlint", "trivy", "gitleaks"]);
    // the asset is the pinned version's, so a version bump without a new asset and sha256 is refused
    for (const p of pins) expect(p[4], p[1]).toContain(p[3]);
    // the download is checked before it is unpacked, and a mismatch exits non-zero
    expect(tool).toMatch(/if \[ "\$got" != "\$sha256" \]; then\n[^\n]*\n {2}exit 1\n/u);
    const all = files.map((f) => text(f)).join("\n");
    // an image reference (a tag or a digest), not trivy's database repository (aquasec/trivy-db)
    for (const image of ["rhysd/actionlint", "aquasec/trivy", "zricethezav/gitleaks"]) expect(all, image).not.toMatch(new RegExp(`${image.replace("/", "\\/")}[:@\\s]`, "u"));
    // each runs through the installer the job copied, the base revision's on a pull request (never the head's
    // own script, which a pull request could rewrite into a fake scanner); the job holds that step before the run
    for (const name of ["actionlint", "trivy", "gitleaks"]) expect(all, name).toContain(`bash "$RUNNER_TEMP/ci-tool.sh" ${name})`);
    expect(all).not.toMatch(/"\$\(scripts\/ci-tool\.sh/u);
    for (const [file, name] of [["ci.yml", "actionlint"], ["ci.yml", "trivy"], ["security.yml", "gitleaks"]] as const) {
      const t = text(file);
      const run = t.indexOf(`bash "$RUNNER_TEMP/ci-tool.sh" ${name})`);
      const installer = t.lastIndexOf('git show "$PR_BASE:scripts/ci-tool.sh" > "$RUNNER_TEMP/ci-tool.sh"', run);
      expect(installer, `${file} ${name}: the base revision's installer before the run`).toBeGreaterThan(-1);
      // no other job's step in between: the installer is this job's own
      expect(t.slice(installer, run), `${file} ${name}`).not.toMatch(/^ {2}[\w-]+:\n/mu);
    }
  });

  it("download every tool over HTTPS only, redirects included", () => {
    expect(read("scripts/ci-tool.sh")).toMatch(/curl [^\n]*--proto '=https' --proto-redir '=https'/u);
  });

  it("scan the full history with gitleaks: no fetch in its job, the base checked present, a shallow clone refused", () => {
    const gitleaks = job(text("security.yml"), "gitleaks");
    expect(gitleaks).toContain("fetch-depth: 0");
    expect(gitleaks).not.toMatch(/git fetch/u);
    expect(gitleaks).toContain('git cat-file -e "$PR_BASE^{commit}" ||');
    const shallow = gitleaks.indexOf('[ "$(git rev-parse --is-shallow-repository)" != false ]');
    expect(shallow).toBeGreaterThan(-1);
    expect(shallow).toBeLessThan(gitleaks.indexOf('"$gitleaks" git .'));
  });

  it("run trivy from an empty directory and refuse an ignore or configuration file in the tree", () => {
    const t = text("ci.yml");
    const step = t.slice(t.indexOf("- name: Trivy (HIGH and CRITICAL fail)"), t.indexOf("- name: Upload SARIF to code scanning"));
    expect(step).toContain("for f in .trivyignore .trivyignore.yaml trivy.yaml trivy.yml; do");
    expect(step).toMatch(/cd "\$\(mktemp -d\)"\n\s+"\$trivy" image/u);
    expect(step).toContain('--output "$out"');
  });

  it("allow exactly the licences scripts/licences.mjs allows", () => {
    const set = /export const ALLOWED = new Set\(\[([^\]]+)\]\)/u.exec(read("scripts/licences.mjs"))?.[1] ?? "";
    const allowed = [...set.matchAll(/"([^"]+)"/gu)].map((m) => m[1] ?? "");
    expect(allowed.length).toBeGreaterThan(5);
    const line = /allow-licenses: (.+)$/mu.exec(text("security.yml"))?.[1] ?? "";
    expect(line.split(",").map((s) => s.trim()).sort()).toEqual(allowed.sort());
  });

  it("publish only from a gate: release.yml's identity and image are this repository's", () => {
    const r = text("release.yml");
    expect(r).toContain("IMAGE: ghcr.io/mavrovde/viafrei-web\n");
    expect(r).toContain("IDENTITY: ^https://github\\.com/mavrovde/viafrei-web/\\.github/workflows/release\\.yml@refs/tags/v[0-9]+\\.[0-9]+\\.[0-9]+$");
    const code = r.split("\n").filter((l) => !/^\s*#/u.test(l)).join("\n");
    expect(code, "only a comment may name the sibling it was copied from").not.toMatch(/viafrei-database/u);
    for (const job of ["gate:", "publish:", "verify:", "tag:", "release-page:"]) expect(r).toContain(`\n  ${job}\n`);
    expect(r).toContain("gh release upload \"$TAG\" scripts/site-pages.txt");
    expect(r).not.toMatch(/npm publish/u);
  });

  // Owner 2026-12-24: every image is built for linux/amd64 only.
  it("build every image for linux/amd64 alone, with no emulation, and ask for the released ones by that platform", () => {
    for (const f of files) {
      const t = text(f).split("\n").filter((l) => !l.includes("pkg:npm/")).join("\n");
      expect(t, f).not.toMatch(/arm64|qemu|binfmt/iu);
      for (const b of t.split("docker/build-push-action@").slice(1)) expect(b.split("\n      - ")[0], `${f}: a build names its platform`).toContain("          platforms: linux/amd64\n");
    }
    expect(text("release.yml").split("          platforms: linux/amd64\n").length - 1).toBe(2);
    expect(read("scripts/pinned-database.sh")).toContain("docker run --rm --platform linux/amd64 ");
    const carry = read("scripts/carry-previous.sh");
    for (const c of ["pull --quiet", "create"]) expect(carry).toContain(`"$DOCKER" ${c} --platform linux/amd64 "$ref"`);
    for (const image of ["VF_DATABASE_IMAGE", "VF_API_IMAGE"]) expect(read("docker-compose.yml")).toMatch(new RegExp(` {4}platform: linux/amd64[^\\n]*\\n {4}image: \\$\\{${image}:`, "u"));
  });

  it("save CI minutes: no schedule but the nights, prose skips every job but one, main runs a release's merge only", () => {
    for (const f of files) {
      if (!NIGHTS.includes(f)) expect(text(f), `${f} has a schedule`).not.toMatch(/^\s+schedule:/mu);
      expect(text(f), `${f} runs on a push to any branch`).not.toMatch(/^ {2}push:\n(?! {4}(branches: \[main\]|tags:))/mu);
    }
    for (const f of ["ci.yml", "security.yml"]) {
      const t = text(f);
      // no workflow-level filter: a skipped workflow never reports its required checks (a merge would need the bypass)
      expect(t, `${f}: a workflow-level paths filter`).not.toMatch(/^\s+paths(-ignore)?:/mu);
      expect(t, `${f}: the changes job`).toContain(`  changes:\n    name: Changes in ${f === "ci.yml" ? "CI" : "Security"} (code, or prose only)\n`);
      // a pull request into another branch has no run, so none stays green when it is moved to main
      expect(t, `${f}: pull requests into main alone`).toMatch(/\n {2}pull_request:\n {4}branches: \[main\]\n {2}push:\n/u);
      expect(t).toContain('push) code="$(bash scripts/changes.sh "$BEFORE" "$AFTER")" ;;');
      expect(t).toContain("*) code=true ;;");
      expect(t).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
      // every other job needs the changes job and runs on code alone: on a pull request, a dispatch or a release's merge
      const jobs = [...t.matchAll(/^ {2}([a-z-]+):\n((?: {4}.*\n|\n)+?)(?= {4}runs-on:)/gmu)].map((m) => [m[1] ?? "", m[2] ?? ""] as const);
      expect(jobs.length, `${f}: jobs read`).toBeGreaterThan(3);
      for (const [name, head] of jobs) {
        if (name === "changes" || name === "tree") continue;
        expect(head, `${f} ${name}: needs changes`).toMatch(/^ {4}needs: (changes|\[changes(, [a-z-]+)+\])$/mu);
        const always = name !== "dependency-review";
        for (const [event, message, code, want] of [["pull_request", "", "true", true], ["pull_request", "", "false", false], ["workflow_dispatch", "", "true", always], ["push", "feat: x (#1)", "true", false], ["push", "chore: release 1.2.3 (#1)", "true", always]] as const) {
          const ctx = { "github.event_name": event, "github.event.head_commit.message": message, "needs.changes.outputs.code": code, "needs.tree.outputs.same": "", "needs.unit.result": "success" };
          expect(Boolean(evalExpr(condOf(t, name), ctx)), `${f} ${name} on ${event} '${message}', code=${code}`).toBe(want);
        }
      }
    }
    const prc = JSON.parse(read("release-please-config.json")) as { "pull-request-title-pattern": string };
    expect(prc["pull-request-title-pattern"], "the release-push condition reads the release commit by this title").toBe("chore: release ${version}");
  });

  it("run the unit suite in four shards behind one required check, spared only on a release's merge whose tree is tested", () => {
    const ci = text("ci.yml");
    expect(unitFaults(ci)).toEqual([]);
    const plant = (from: string, to: string): string => {
      expect(ci, from).toContain(from);
      return unitFaults(ci.replace(from, to)).join("; ");
    };
    expect(plant("needs.tree.outputs.same != 'true'", "needs.tree.outputs.same == 'false'")).toContain("the shards run=false on pull_request");
    expect(plant("    if: \"github.event_name == 'push' && startsWith(github.event.head_commit.message, 'chore: release ')\"\n", "    if: always()\n")).toContain("the tree job runs on pull_request");
    expect(plant("always() && needs.changes", "!cancelled() && needs.changes")).toContain("the required fan-in can be skipped on a cancelled run");
    expect(plant("        shard: [1, 2, 3, 4]\n", "        shard: [1, 2, 3]\n")).toContain("the matrix");
    expect(plant('"$GITHUB_SHA" ci.yml coverage', '"$GITHUB_SHA" security.yml coverage')).toContain("same-tree.sh");
    expect(plant("$SAME == true && $SHARDS == skipped", "$SHARDS == skipped")).toContain("push skipped success false");
    expect(plant("[[ $SHARDS == success ]] ||", "[[ $SHARDS != failure ]] ||")).toContain("pull_request cancelled skipped");
    expect(plant("for k in 1 2 3 4; do", "for k in 1 2 3; do")).toContain("shard 4");
  });

  it("hand SonarCloud the coverage of the run that tested the tree, and only of a green suite", () => {
    const ci = text("ci.yml");
    expect(job(ci, "sonar")).toContain("    needs: [changes, tree, unit]\n");
    expect(job(ci, "sonar")).toContain("          run-id: ${{ needs.tree.outputs.run || github.run_id }}\n");
    for (const result of ["failure", "cancelled", "skipped"]) expect(Boolean(evalExpr(condOf(ci, "sonar"), { "github.event_name": "pull_request", "github.event.head_commit.message": "", "needs.changes.outputs.code": "true", "needs.unit.result": result })), result).toBe(false);
  });

  it("ask SonarCloud again when it does not answer, and carry on after an error in that one step alone", () => {
    const sonar = job(text("ci.yml"), "sonar");
    expect(read("sonar-project.properties")).toMatch(/^sonar\.host\.url=https:\/\/sonarcloud\.io$/mu);
    expect(sonar).toContain("        id: scan\n        continue-on-error: true ");
    expect(sonar).toContain("        if: steps.scan.outcome == 'failure'\n        env:\n          SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}\n        run: scripts/sonar-again.sh\n");
    expect(files.flatMap((f) => [...text(f).matchAll(/^ +continue-on-error:/gmu)].map(() => f))).toEqual(["ci.yml"]);
  });

  it("ask the registry and the signing service again in a release", () => {
    for (const line of text("release.yml").split("\n")) if (/^ +(?:run: )?(?:\S+again\.sh )?(?:cosign (?:sign|attest|verify)|gh attestation verify|docker pull|docker buildx imagetools create)/u.test(line)) expect(line).toMatch(/^ +(?:run: )?scripts\/again\.sh /u);
    expect(text("release.yml").match(/scripts\/again\.sh /gu)?.length).toBe(7);
  });

  it("give every job a name of its own: a required check two jobs report under one name is either of them", () => {
    const names = files.flatMap((f) => [...text(f).matchAll(/^ {4}name: (.+)$/gmu)].map((m) => (m[1] ?? "").trim()));
    expect(names.length).toBeGreaterThan(20);
    // the nights share two names, which night.sh goes by, and are no check of a pull request
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual(["What this night runs", "Report the night"].slice(0, 2 * (NIGHTS.length - 1)));
  });

  it("judge a pull request by the base's copy of the rules, and fail when it cannot be read", () => {
    for (const f of ["ci.yml", "security.yml"]) {
      expect(text(f), `${f}: a hidden failed read`).not.toMatch(/git (?:show|cat-file)[^\n]*2> \/dev\/null/u);
      const script = stepScript(text(f), "Does the change touch more than prose?");
      const dir = mkdtempSync(join(tmpdir(), "wf-base-"));
      try {
        // a git that answers for the base's copy, or fails as a blob that does not download does; the copy in the tree says "false"
        writeFileSync(join(dir, "git"), '#!/usr/bin/env bash\n[ "$ANSWER" = yes ] || { echo "fatal: could not fetch" >&2; exit 128; }\necho "echo true"\n', { mode: 0o755 });
        const judge = (ANSWER: string): { status: number; out: string } => runStep(script, { PATH: `${dir}:${process.env["PATH"] ?? ""}`, RUNNER_TEMP: dir, EVENT: "pull_request", PR_BASE: "b", PR_HEAD: "h", ANSWER });
        expect(judge("yes"), f).toEqual({ status: 0, out: "code=true\n" });
        expect(judge("no"), f).toMatchObject({ out: "" });
        expect(judge("no").status, f).not.toBe(0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("name every required check of docs/RELEASING.md as a job", () => {
    const doc = read("docs/RELEASING.md");
    const block = /<!-- required-checks:begin -->([\s\S]*?)<!-- required-checks:end -->/u.exec(doc)?.[1] ?? "";
    const required = [...block.matchAll(/^- `([^`]+)`/gmu)].map((m) => m[1] ?? "");
    expect(required.length).toBeGreaterThan(5);
    const names = new Set(files.flatMap((f) => [...text(f).matchAll(/^ {4}name: (.+)$/gmu)].map((m) => (m[1] ?? "").trim())));
    for (const c of required) expect(names.has(c), `required check "${c}" is no job's name`).toBe(true);
  });

  it("gate a release on exactly the required checks that run on a push (scripts/ci-gate.ts REQUIRED_JOBS)", () => {
    const block = /<!-- required-checks:begin -->([\s\S]*?)<!-- required-checks:end -->/u.exec(read("docs/RELEASING.md"))?.[1] ?? "";
    const required = [...block.matchAll(/^- `([^`]+)`/gmu)].map((m) => m[1] ?? "");
    // Dependency review runs on pull requests only, so a release's push run never has it
    const pullOnly = ["Dependency review"];
    for (const c of pullOnly) expect(required).toContain(c);
    expect([...new Set(Object.values(REQUIRED_JOBS).flat())].sort()).toEqual(required.filter((c) => !pullOnly.includes(c)).sort());
    // the Changes job gates every other job of both workflows, so both runs must carry it
    for (const jobs of Object.values(REQUIRED_JOBS)) expect(jobs.filter((j) => j.startsWith("Changes in ")).length).toBe(1);
    for (const [wf, jobs] of Object.entries(REQUIRED_JOBS)) {
      const names = [...read(wf).matchAll(/^ {4}name: (.+)$/gmu)].map((m) => (m[1] ?? "").trim());
      for (const j of jobs) expect(names, `${wf}: ${j}`).toContain(j);
    }
  });

  it("read no private image: this repository's own token pushes its image, and the releases before it are found by the script (#358)", () => {
    const ci = text("ci.yml");
    expect(ci).not.toContain("docker/login-action@");
    expect(ci, "a job asks for packages it no longer reads").not.toMatch(/packages: read/u);
    const r = text("release.yml");
    expect(ci + r).not.toContain("GHCR_READ_TOKEN");
    expect(r.split("password: ${{ secrets.GITHUB_TOKEN }}").length).toBe(r.split("docker/login-action@").length);
    const pub = job(r, "publish");
    // a signature is checked before an image is carried, and the build is given what the script found
    const order = ["docker/login-action@", "sigstore/cosign-installer@", "scripts/carry-previous.sh", "- id: build\n"].map((x) => pub.indexOf(x));
    expect(order.every((x) => x > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(pub).toContain("WEB_ASSETS_PREVIOUS=${{ steps.carry.outputs.refs }}");
    // the built image is asked for their stylesheets before a tag names it
    const verify = r.indexOf("bash scripts/carried-stylesheet.sh");
    expect(verify).toBeGreaterThan(r.indexOf("scripts/image-smoke.sh"));
    expect(verify).toBeLessThan(r.indexOf("imagetools create"));
    // the pre-release run reads recordings of the retired app, never the app (viafrei-web#53), and holds no secret
    const pre = text("pre-release.yml");
    expect(pre).not.toMatch(/secrets\./u);
    expect(pre).not.toContain("docker/login-action@");
  });

  it("run what is heavy at night alone: every page and picture, the budgets, Lighthouse, the scan, every mutant", () => {
    expect(NIGHTS).toEqual(["mutation-nightly.yml", "pages-nightly.yml"]);
    const heavy = ["npm run web:budget", "npm run web:lighthouse", "npm run web:latency", "scripts/zap-scan.sh", "scripts/web-i18n-mutation.sh", "npm run --silent mutation", 'npm run web:e2e -- --shard=', 'npm run web:visual -- --shard=']
    for (const run of heavy) {
      expect(NIGHTS.filter((f) => text(f).includes(run)), run).toHaveLength(1);
      for (const f of files.filter((x) => !NIGHTS.includes(x))) expect(text(f), `${f} runs ${run}`).not.toContain(run);
    }
    for (const f of NIGHTS) {
      const t = text(f);
      // on main by schedule and by hand, on nothing else, and at one hour of Berlin in winter and in summer
      const [, winter, summer] = /\non:\n {2}schedule:\n {4}- cron: "7 (\d) \* 1-3,11,12 \*"[^\n]*\n {4}- cron: "7 (\d) \* 4-10 \*"[^\n]*\n {2}workflow_dispatch:\n {4}inputs:\n {6}repeat:\n/u.exec(t.replaceAll('"27 ', '"7 ')) ?? [];
      expect(Number(winter) - Number(summer), `${f}: the two crons`).toBe(1);
      expect(t, "a red step must be red").not.toContain("continue-on-error");
      expect(t, "a night is never cut by the next").toContain(`concurrency:\n  group: ${f.replace(".yml", "")}\n  cancel-in-progress: false\n`);
      // the parts the plan is asked for are the jobs, by the last word of their names, and the report reads each
      const parts = /run: scripts\/night\.sh plan ([a-z ]+) \|/u.exec(t)?.[1]?.split(" ") ?? [];
      expect(parts.length, f).toBeGreaterThan(1);
      for (const p of parts) {
        const j = job(t, p);
        expect(j, `${f} ${p}`).toMatch(new RegExp(`^ {4}name: "[^\\n]+: ${p}"\\n {4}needs: question\\n {4}if: contains\\(needs\\.question\\.outputs\\.parts, '"${p}"'\\)\\n`, "u"));
        expect(job(t, "report"), `${f}: the report reads ${p}`).toContain(` ${p}=\${{ needs.${p}.result }}`);
        expect(j, `${f} ${p}: one red shard hides no other`).not.toMatch(/matrix:/u.test(j) ? /fail-fast: true/u : /fail-fast/u);
      }
      expect(job(t, "report")).toContain(`    needs: [question, ${parts.join(", ")}]\n    if: \${{ always() && github.ref == 'refs/heads/main' }}\n`);
      expect(new Set([...t.matchAll(/secrets\.(\w+)/gu)].map((m) => m[1]))).toEqual(new Set(["GITHUB_TOKEN"]));
      expect(t.split("issues: write").length - 1, `${f}: the report alone writes issues`).toBe(1);
      // a check that could not be made is passed on, and fails the job under the one name that is no finding (night.sh try)
      for (const p of parts) {
        const tried = [...job(t, p).matchAll(/\n {8}id: (\w+)\n(?:(?! {6}- )[^\n]*\n)*?[^\n]*scripts\/night\.sh try /gu)].map((m) => m[1] ?? "");
        const guard = `      - name: The check could be made\n        env:\n          UNCHECKED: ${tried.map((id) => `\${{ steps.${id}.outputs.unchecked }}`).join("")}\n        run: test -z "$UNCHECKED"\n`;
        expect(job(t, p).split("night.sh try ").length - 1, `${f} ${p}: each has an id`).toBe(tried.length);
        expect(tried.length === 0 ? !job(t, p).includes("The check could be made") : job(t, p).trimEnd().endsWith(guard.trimEnd()), `${f} ${p}`).toBe(true);
        expect(tried.length > 0, `${f} ${p}`).toBe(["pictures", "weight", "lighthouse", "scan"].includes(p));
      }
      // a step that only fetches is named so: its failure is a broken machine, not a finding (night.sh)
      for (const m of t.matchAll(/^ {6}- (?:uses: \.\/|run: )(.*)$/gmu)) expect(m[0], `${f}: a step without a name`).toBe("");
    }
    // the account's machines at once: the shards of both nights, for the two may meet when GitHub starts one late
    const machines = (t: string): number => [...t.matchAll(/^ {8}shard: \[([\d, ]+)\]$/gmu)].reduce((n, m) => n + (m[1]?.split(",").length ?? 0), 0) + [...t.matchAll(/^ {4}name: "[^"$]+: [a-z]+"$/gmu)].length;
    expect(NIGHTS.map((f) => machines(text(f)))).toEqual([9, 14]);
  });

  it("run every browser file in nine shards of a night, and every picture in two", () => {
    const night = text("pages-nightly.yml");
    const e2e = job(night, "browser");
    expect(e2e).toContain("    strategy:\n      fail-fast: false\n      matrix:\n        shard: [1, 2, 3, 4, 5, 6, 7, 8, 9]\n");
    expect(e2e).toContain('          SHARD: ${{ matrix.shard }}\n        run: npm run web:e2e -- --shard="$SHARD/9"\n');
    expect(read("packages/web/test/shard-plan.test.ts")).toContain("\nconst SHARDS = 9;\n");
    const mutants = job(text("mutation-nightly.yml"), "mutants");
    expect(mutants).toContain("        shard: [1, 2, 3, 4, 5, 6, 7, 8]\n");
    expect(mutants).toContain('run: npm run --silent mutation -- "--shard=$SHARD/8" | tee -a "$GITHUB_STEP_SUMMARY"\n        shell: bash ');
    expect(job(night, "pictures")).toContain('        run: VISUAL_ACTUAL_DIR="$RUNNER_TEMP/visual-actual" scripts/night.sh try npm run web:visual -- --shard="$SHARD/2"\n');
    expect(night, "a whole night is never a choice").not.toMatch(/WEB_AUDIT_PAGES|--small|--pages/u);
  });

  it("run the pages a change touches before a release, chosen by one job, and pictures of them", () => {
    const pre = text("pre-release.yml");
    expect(pre).toMatch(/\non:\n {2}workflow_dispatch:\n {2}pull_request:\n {4}paths: \[\.github\/workflows\/pre-release\.yml\]\n\n/u);
    expect(pre, "a red step must be red").not.toContain("continue-on-error");
    const choice = job(pre, "pages");
    expect(choice, "the last release's tag is in the checkout").toContain("          fetch-depth: 0 ");
    expect(choice).toContain("        id: choice\n        run: node scripts/changed-pages.ts\n");
    for (const o of ["suite", "pages", "pictures"]) {
      expect(choice).toContain(`      ${o}: \${{ steps.choice.outputs.${o} }}\n`);
      expect(pre.split(`needs.pages.outputs.${o}`).length - 1, o).toBe(1);
    }
    const e2e = job(pre, "web-e2e");
    expect(e2e).toContain("      fail-fast: false\n      matrix:\n        part: ${{ fromJSON(needs.pages.outputs.suite) }}\n");
    expect(e2e).toContain("          WEB_AUDIT_PAGES: ${{ needs.pages.outputs.pages }}\n");
    expect(job(pre, "web-visual")).toContain('npm run web:visual -- "${chosen[@]}" --shard="$SHARD/2"\n');
    // the names a meant change is recorded by are the same kinds
    const pictures = text("pictures.yml");
    expect(pictures).toMatch(/\non:\n {2}workflow_dispatch:\n {4}inputs:\n {6}pages:\n/u);
    expect(pictures).toContain('npm run web:visual -- --update "${chosen[@]}" --shard="$SHARD/2"\n');
  });

  it("prepare every job with a browser alike, and upload the pictures that failed as they were taken", () => {
    for (const [f, id, steps] of [
      ["pre-release.yml", "web-e2e", ["npm run web:e2e"]],
      ["pre-release.yml", "web-visual", ["npm run web:visual --"]],
      ["pictures.yml", "record", ["npm run web:visual --"]],
      ["pages-nightly.yml", "browser", ["npm run web:e2e"]],
      ["pages-nightly.yml", "pictures", ["npm run web:visual -- --shard"]],
      ["pages-nightly.yml", "weight", ["npm run web:budget", "npm run web:latency"]],
      ["pages-nightly.yml", "lighthouse", ["npm run web:lighthouse"]],
    ] as const) {
      const w = job(text(f), id);
      let at = -1;
      for (const st of ["npm ci --ignore-scripts", "npm run pinned", "uses: ./.github/actions/chromium", "npm run web:build", ...steps]) {
        const i = w.indexOf(st);
        expect(i, `${f} ${id} runs ${st} after the step before`).toBeGreaterThan(at);
        at = i;
      }
      expect(w, `${f} ${id}: no cache of its own, the browser by the shared step alone`).not.toMatch(/actions\/cache|web:browsers|cache: npm/u);
      const compares = w.includes("id: visual\n");
      expect(w.split("\n        if:").length - 1, `${f} ${id}: conditional steps`).toBe(compares ? 1 : 0);
      if (compares) {
        expect(w, "the baselines are in this checkout").not.toContain("sparse-checkout");
        expect(w).toContain("        if: failure() && steps.visual.outcome == 'failure'\n        uses: actions/upload-artifact@");
        expect(w).toContain('VISUAL_ACTUAL_DIR="$RUNNER_TEMP/visual-actual"');
      }
    }
  });

  it("install the browser in one step, of Playwright's version alone, with a time limit and a second try", () => {
    const step = read(CHROMIUM);
    for (const f of files) expect(text(f), f).not.toContain("web:browsers");
    // the download is kept by that version, restored before the install; another version's browser is never taken
    expect(step.indexOf("uses: actions/cache@")).toBeGreaterThan(step.indexOf("require(\"playwright/package.json\").version"));
    expect(step.indexOf("npm run web:browsers")).toBeGreaterThan(step.indexOf("uses: actions/cache@"));
    expect(step).toContain("path: ~/.cache/ms-playwright\n        key: chromium-${{ runner.os }}-${{ runner.arch }}-playwright-${{ steps.playwright.outputs.version }}\n");
    expect(step, "a failed read of the version is red").toContain("version=$(node -p 'require(\"playwright/package.json\").version')\n        echo \"version=$version\" >> \"$GITHUB_OUTPUT\"\n");
    expect(step).not.toMatch(/^\s+(?:restore-keys|if|continue-on-error):/mu);
    // two tries of four minutes stay inside a job's fifteen with the suite after a first that hung
    expect(/timeout --kill-after=10s (\d+)s npm run web:browsers/u.exec(step)?.[1]).toBe("240");
    expect(step).toContain("for try in 1 2; do");
    expect(step.trimEnd().endsWith("exit 1"), "both tries gone is red").toBe(true);
  });

  it("gather every job of the pre-release run in one fan-in that only successes pass", () => {
    const pre = text("pre-release.yml");
    expect(fanInFaults(pre)).toEqual([]);
    const plant = (from: string, to: string): string => {
      expect(pre, from).toContain(from);
      return fanInFaults(pre.replace(from, to)).join("; ");
    };
    expect(plant("[pages, web-e2e, web-visual]", "[pages, web-visual]")).toContain("does not need web-e2e");
    expect(plant("web-visual]\n    if: always()\n", "web-visual]\n    if: ${{ !cancelled() }}\n")).toContain("does not run on every end");
    expect(plant("CHOICE BROWSER_SUITE VISUAL; do", "CHOICE BROWSER_SUITE; do")).toContain("passes with VISUAL skipped");
    expect(plant("== success ]] ||", "!= failure ]] ||")).toContain("passes with BROWSER_SUITE skipped");
    expect(plant("VISUAL: ${{ needs.web-visual.result }}", "VISUAL: ${{ needs.web-e2e.result }}")).toContain("does not read web-visual");
  });

  it("publish only what the gate let through: CI, Security and the pre-release run of exactly the tag's tree and the nights", () => {
    const r = text("release.yml");
    const gate = job(r, "gate");
    for (const s of ['bash scripts/ci-gate.sh "$SHA"', 'run: scripts/pre-release-passed.sh "$SHA"', "run: scripts/night.sh clear"]) expect(gate).toContain(s);
    expect(gate.split("        if: steps.tag.outputs.publish == 'true'\n").length - 1, "the setup and the three checks").toBe(4);
    for (const [result, publish, want] of [["success", "true", true], ["failure", "true", false], ["skipped", "", false], ["cancelled", "true", false], ["success", "false", false], ["success", "", false]] as const) {
      expect(Boolean(evalExpr(condOf(r, "publish"), { "needs.gate.result": result, "needs.gate.outputs.publish": publish })), `gate ${result}, publish='${publish}'`).toBe(want);
    }
    for (const j of ["verify", "tag", "release-page"]) expect(job(r, j), j).toMatch(/^ {4}name: [^\n]+\n {4}needs: \[gate, publish[\],]/u);
    expect(job(r, "verify")).toContain("    if: ${{ !cancelled() && needs.publish.result == 'success' }}\n");
    expect(job(r, "tag")).toContain("    if: ${{ !cancelled() && needs.publish.result == 'success' && needs.verify.result == 'success' }}\n");
    expect(job(r, "release-page")).toContain("    if: ${{ !cancelled() && needs.publish.result == 'success' && needs.tag.result == 'success' }}\n");
    expect(r).toContain("concurrency:\n  group: release\n  cancel-in-progress: false\n");
    // a dispatch on a branch is refused before anything is checked out
    const on = stepScript(r, "The run is on its tag");
    expect(runStep(on, { TAG: "main", GITHUB_REF: "refs/heads/main" }).status).toBe(1);
    expect(runStep(on, { TAG: "v1.2.3", GITHUB_REF: "refs/tags/v1.2.3" }).status).toBe(0);
    // and before the tag is made, so a release without its run spends no version
    const tag = job(text("release-please.yml"), "tag");
    const at = ["bash scripts/ci-gate.sh", 'scripts/pre-release-passed.sh "$SHA"', "run: scripts/night.sh clear", "- name: Create the annotated tag"].map((s) => tag.indexOf(s));
    expect(at[0]).toBeGreaterThan(0);
    expect(at[1]).toBeGreaterThan(at[0] ?? 0);
    expect(at[2]).toBeGreaterThan(at[1] ?? 0);
    expect(at[3]).toBeGreaterThan(at[2] ?? 0);
  });

  // viafrei-web#51 (the owner's decision 18 in #55): every test pipeline here stays at or under 30 minutes.
  it("cap every job of every workflow at 30 minutes, those of the release, the pre-release, the pictures and the nights at 15", () => {
    let n = 0;
    for (const f of files) {
      const t = text(f);
      const body = /^jobs:\n([\s\S]*)$/mu.exec(t)?.[1] ?? "";
      const ids = [...body.matchAll(/^ {2}([A-Za-z0-9_-]+):\n/gmu)].map((m) => m[1] ?? "");
      expect(ids.length, `${f} has jobs`).toBeGreaterThan(0);
      for (const id of ids) {
        const j = job(t, id);
        const m = /^ {4}timeout-minutes: (\d+)$/mu.exec(j);
        expect(m, `${f} ${id} has timeout-minutes`).not.toBeNull();
        // the release's jobs at the owner's 15 minutes per job (release run 47804545479: a 25-minute shard)
        expect(Number(m?.[1]), `${f} ${id}`).toBeLessThanOrEqual(f.endsWith("release.yml") || f === "pictures.yml" || NIGHTS.includes(f) ? 15 : 30);
        n++;
      }
    }
    expect(n).toBeGreaterThan(20);
  });

  it("send a prose file a test reads through the suites (scripts/changes.sh TESTED_PROSE)", () => {
    const listed = (/^TESTED_PROSE="([^"]+)"$/mu.exec(read("scripts/changes.sh"))?.[1] ?? "").split(" ");
    const tests = ["test", "packages/web/test"].flatMap((d) => readdirSync(join(REPO, d)).filter((f) => f.endsWith(".ts")).map((f) => read(`${d}/${f}`)));
    const named = new Set(tests.flatMap((t) => [...t.matchAll(/["'`(]((?:docs\/|packages\/)[\w./-]+\.md)["'`)]/gu)].map((m) => m[1] ?? "")));
    const here = [...named].filter((p) => existsSync(join(REPO, p))).sort();
    expect(here.length).toBeGreaterThan(1);
    for (const p of here) expect(listed, p).toContain(p);
  });

  it("document a tag ruleset whose one bypass is the admin role", () => {
    const doc = read("docs/RELEASING.md");
    expect(doc, "GitHub refuses an Integration bypass actor on a user-owned repository (422)").not.toMatch(/"actor_type": "Integration"/u);
    expect(doc).toContain('{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }');
  });
});

/** Every promise of the sharded unit suite and of the tree that spares it, against ci.yml's text; [] when all hold. */
function unitFaults(ci: string): string[] {
  const out: string[] = [];
  const release = "chore: release 1.2.3 (#1)";
  for (const [event, message, same] of [["pull_request", "", ""], ["push", release, "false"], ["push", release, ""], ["push", release, "true"]] as const) {
    const ctx = { "github.event_name": event, "github.event.head_commit.message": message, "needs.changes.outputs.code": "true", "needs.tree.outputs.same": same };
    const shards = Boolean(evalExpr(condOf(ci, "unit-shards"), ctx));
    if (shards !== (same !== "true")) out.push(`the shards run=${String(shards)} on ${event} same='${same}'`);
    if (!evalExpr(condOf(ci, "unit"), ctx)) out.push(`the fan-in does not run on ${event} same='${same}'`);
    if (Boolean(evalExpr(condOf(ci, "tree"), ctx)) !== (event === "push")) out.push(`the tree job runs on ${event}, or not on a release's merge`);
  }
  if (!condOf(ci, "unit").startsWith("always() && ")) out.push("the required fan-in can be skipped on a cancelled run");
  if (!job(ci, "unit").includes("    name: Unit tests\n    needs: [changes, tree, unit-shards]\n")) out.push("the fan-in is not Unit tests over the shards");
  const shards = job(ci, "unit-shards");
  if (!shards.includes("      fail-fast: false\n      matrix:\n        shard: [1, 2, 3, 4]\n") || !shards.includes('npm run coverage -- --shard="$SHARD/4" ')) out.push("the matrix is not the four shards of --shard k/4");
  if (!job(ci, "tree").includes('        run: scripts/same-tree.sh "$GITHUB_SHA" ci.yml coverage\n')) out.push("the tree job does not ask same-tree.sh about ci.yml and its coverage");
  const script = stepScript(ci, "Every shard finished green, or the same tree is tested already");
  for (const [event, SHARDS, TREE, SAME, want] of [
    ["pull_request", "success", "skipped", "", "merge=true"],
    ["push", "success", "success", "false", "merge=true"],
    ["push", "skipped", "success", "true", "merge=false"],
    ["pull_request", "skipped", "skipped", "", ""],
    ["pull_request", "cancelled", "skipped", "", ""],
    ["pull_request", "failure", "skipped", "", ""],
    ["pull_request", "skipped", "success", "true", ""],
    ["push", "skipped", "success", "false", ""],
    ["push", "skipped", "failure", "true", ""],
    ["push", "failure", "success", "true", ""],
    ["push", "cancelled", "success", "true", ""],
  ] as const) {
    const r = runStep(script, { GITHUB_EVENT_NAME: event, SHARDS, TREE, SAME });
    if ((r.status === 0) !== (want !== "") || r.out.trim() !== want) out.push(`the fan-in answers ${String(r.status)} '${r.out.trim()}' on ${event} ${SHARDS} ${TREE} ${SAME}`);
  }
  const asked = /for k in ([\d ]+); do/u.exec(stepScript(ci, "Four parts, one report"))?.[1]?.split(" ") ?? [];
  for (const k of ["1", "2", "3", "4"]) if (!asked.includes(k)) out.push(`the merge does not ask for the report of shard ${k}`);
  return out;
}

/** Every promise of pre-release.yml's fan-in, by running its step; [] when all hold. */
function fanInFaults(pre: string): string[] {
  const out: string[] = [];
  const fan = job(pre, "pre-release");
  const ids = [...(pre.split("\njobs:\n")[1] ?? "").matchAll(/^ {2}([a-z0-9-]+):\n/gmu)].map((m) => m[1] ?? "").filter((id) => id !== "pre-release");
  if (ids.length !== 3) out.push(`${String(ids.length)} jobs read, not three`);
  const needs = (/^ {4}needs: \[(.+)\]$/mu.exec(fan)?.[1] ?? "").split(", ");
  for (const id of ids) {
    if (!needs.includes(id)) out.push(`the fan-in does not need ${id}`);
    if (!fan.includes(`: \${{ needs.${id}.result }}\n`)) out.push(`the fan-in does not read ${id}`);
    if (jobIf(job(pre, id)) !== "") out.push(`${id} is conditional`);
  }
  if (jobIf(fan) !== "always()") out.push("the fan-in does not run on every end of the others");
  if (!fan.startsWith("    name: Pre-release\n")) out.push("the fan-in is not the job pre-release-passed.sh asks for");
  const names = [...fan.matchAll(/^ {10}([A-Z_]+): /gmu)].map((m) => m[1] ?? "");
  const green = Object.fromEntries(names.map((n) => [n, "success"]));
  const script = stepScript(pre, "Every check finished green");
  if (runStep(script, green).status !== 0) out.push("the fan-in is red on successes alone");
  for (const n of names) for (const bad of ["skipped", "cancelled", "failure", ""]) if (runStep(script, { ...green, [n]: bad }).status === 0) out.push(`the fan-in passes with ${n} ${bad}`);
  return out;
}

/** Runs a script with a stand-in gh that answers by the start of the path (the --jq is not applied); an unlisted path is a failed read. */
function withGh(script: string, args: string[], answers: Record<string, string>): { out: string; status: number; err: string; asked: string } {
  const dir = mkdtempSync(join(tmpdir(), "wf-gh-"));
  try {
    const cases = Object.entries(answers).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => `  *"repos/o/r/${k}"*) printf '%s\\n' '${v}' ;;`);
    writeFileSync(join(dir, "gh"), `#!/usr/bin/env bash\necho "$*" >> "${dir}/asked"\ncase "$*" in\n${cases.join("\n")}\n  *) exit 1 ;;\nesac\n`, { mode: 0o755 });
    writeFileSync(join(dir, "out"), "");
    writeFileSync(join(dir, "asked"), "");
    const r = spawnSync(join(REPO, "scripts", script), args, { env: { PATH: process.env["PATH"] ?? "", GH_REPO: "o/r", GH_BIN: join(dir, "gh"), GITHUB_OUTPUT: join(dir, "out") }, encoding: "utf8" });
    return { out: readFileSync(join(dir, "out"), "utf8").trim(), status: r.status ?? -1, err: r.stderr, asked: readFileSync(join(dir, "asked"), "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const [A40, B40, C40] = ["a", "b", "c"].map((c) => c.repeat(40)) as [string, string, string];
const without = (o: Record<string, string>, k: string): Record<string, string> => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));

describe("scripts/same-tree.sh", () => {
  const JOBS = "skipped Tree tested already\nsuccess Lint\nsuccess Unit tests";
  const ok: Record<string, string> = {
    [`commits/${A40}/pulls`]: B40,
    [`git/commits/${A40}`]: C40,
    [`git/commits/${B40}`]: C40,
    "actions/workflows/ci.yml/runs": "7 completed success",
    "actions/runs/7/jobs": JOBS,
    "actions/runs/7/artifacts": "coverage",
  };
  const args = [A40, "ci.yml", "coverage"];
  it("says true, and names the run, when the head has exactly the same tree and every job of its run passed", () => {
    expect(withGh("same-tree.sh", args, ok)).toMatchObject({ out: "run=7\nsame=true", status: 0 });
  });
  it.each<[string, Record<string, string>]>([
    ["another tree", { ...ok, [`git/commits/${B40}`]: "d".repeat(40) }],
    ["no pull request", { ...ok, [`commits/${A40}/pulls`]: "" }],
    ["two pull requests", { ...ok, [`commits/${A40}/pulls`]: `${B40}\n${B40}` }],
    ["a failed run", { ...ok, "actions/workflows/ci.yml/runs": "7 completed failure" }],
    ["a run still going", { ...ok, "actions/workflows/ci.yml/runs": "7 in_progress null" }],
    ["no run", { ...ok, "actions/workflows/ci.yml/runs": "null null null" }],
    ["a skipped job in a green run", { ...ok, "actions/runs/7/jobs": `${JOBS}\nskipped Unit tests shard` }],
    ["a cancelled job", { ...ok, "actions/runs/7/jobs": `${JOBS}\ncancelled Lint` }],
    ["a run without jobs", { ...ok, "actions/runs/7/jobs": "" }],
    ["an expired coverage report", { ...ok, "actions/runs/7/artifacts": "" }],
    ["nothing readable", {}],
    ["an unreadable tree", without(ok, `git/commits/${A40}`)],
    ["unreadable runs", without(ok, "actions/workflows/ci.yml/runs")],
    ["unreadable jobs", without(ok, "actions/runs/7/jobs")],
    ["unreadable artifacts", without(ok, "actions/runs/7/artifacts")],
  ])("says false on %s, so the shards run", (_n, answers) => {
    expect(withGh("same-tree.sh", args, answers)).toMatchObject({ out: "same=false", status: 0 });
  });
  it("refuses a call without a commit, a workflow or an artifact", () => {
    for (const bad of [["main", "ci.yml", "coverage"], [A40, "../ci", "coverage"], [A40, "ci.yml"]]) expect(withGh("same-tree.sh", bad, ok).status).toBe(2);
  });
});

describe("scripts/pre-release-passed.sh", () => {
  const JOBS = "success Web browser suite shard (1)\nsuccess DAST (OWASP ZAP against the container)\nsuccess Pre-release";
  const RUNS = "actions/workflows/pre-release.yml/runs";
  const ok: Record<string, string> = { [`git/commits/${A40}`]: C40, [RUNS]: "9 completed success", "actions/runs/9/jobs": JOBS };
  const judge = (answers: Record<string, string>): number => withGh("pre-release-passed.sh", [A40], answers).status;

  it("passes on a green dispatched run of exactly that tree, asked for by its tree", () => {
    const r = withGh("pre-release-passed.sh", [A40], ok);
    expect(r.status, r.err).toBe(0);
    for (const s of ["event=workflow_dispatch", `.head_commit.tree_id == "${C40}"`, '.head_repository.full_name == "o/r"', "sort_by(.created_at) | last"]) expect(r.asked).toContain(s);
  });

  it("refuses a missing run and says what to run", () => {
    const r = withGh("pre-release-passed.sh", [A40], { ...ok, [RUNS]: "" });
    expect(r.status).toBe(1);
    expect(r.err).toContain("gh workflow run pre-release.yml --ref");
  });

  it("refuses a run that is red, cancelled or not finished, and one with a job that is not a success", () => {
    for (const bad of ["completed failure", "completed cancelled", "completed skipped", "completed timed_out", "in_progress null", "queued null"]) expect(judge({ ...ok, [RUNS]: `9 ${bad}` }), bad).toBe(1);
    for (const bad of ["skipped", "cancelled", "failure", "null"]) for (const name of ["Web visual", "Pre-release"]) expect(judge({ ...ok, "actions/runs/9/jobs": `${JOBS}\n${bad} ${name}` }), `${bad} ${name}`).toBe(1);
    expect(judge({ ...ok, "actions/runs/9/jobs": "success Web browser suite shard (1)" }), "no fan-in").toBe(1);
    expect(judge({ ...ok, "actions/runs/9/jobs": "" }), "no job").toBe(1);
  });

  it("cannot judge (exit 2) what it cannot read, and never passes it", () => {
    for (const k of Object.keys(ok)) expect(judge(without(ok, k)), k).toBe(2);
    expect(judge({ ...ok, [`git/commits/${A40}`]: "null" })).toBe(2);
    expect(withGh("pre-release-passed.sh", ["v1.2.3"], ok).status).toBe(2);
  });

  it("the filter it asks with keeps the newest run of this tree in this repository, a red one too", () => {
    const run = (id: number, tree: string, day: number, conclusion: string, repo = "o/r"): unknown => ({ id, status: "completed", conclusion, created_at: `2026-01-0${String(day)}T00:00:00Z`, head_repository: { full_name: repo }, head_commit: { tree_id: tree } });
    const asked = withGh("pre-release-passed.sh", [A40], ok).asked.split("\n").find((l) => l.includes(RUNS)) ?? "";
    const filter = asked.split(" --jq ")[1] ?? "";
    const pick = (...runs: unknown[]): string => execFileSync("jq", ["-r", filter], { input: JSON.stringify({ workflow_runs: runs }), encoding: "utf8" }).trim();
    expect(pick(run(1, C40, 1, "success"), run(2, C40, 2, "failure"), run(3, B40, 3, "success"), run(4, C40, 4, "success", "x/r"))).toBe("2 completed failure");
    expect(pick(run(3, B40, 3, "success"))).toBe("");
  });
});

describe("the coverage report", () => {
  it("covers every source SonarCloud analyses: a source left out of the lcov reads as never run (#51)", () => {
    const sources = /^sonar\.sources=(.+)$/mu.exec(read("sonar-project.properties"))?.[1]?.split(",") ?? [];
    expect(sources.length).toBeGreaterThan(0);
    const coverage = read("vitest.config.ts").split("coverage: {")[1] ?? "";
    const include = [...(/^ *include: \[([^\]\n]*)\]/mu.exec(coverage)?.[1] ?? "").matchAll(/"([^"]+)"/gu)].map((m) => m[1]);
    for (const dir of sources) expect(include, `vitest.config.ts coverage.include names ${dir}/**`).toContain(`${dir.trim()}/**`);
  });
});

/** What in .github/dependabot.yml would let its pull requests take the machines from our own work. */
export function dependabotFaults(text: string): string[] {
  const entries = text.split(/^ {2}- (?=package-ecosystem: )/mu).slice(1);
  if (entries.length === 0) return ["it watches nothing"];
  return entries.flatMap((e) => {
    const name = /^package-ecosystem: (\S+)/u.exec(e)?.[1] ?? "?";
    const faults: string[] = [];
    if (!/^ {4}rebase-strategy: disabled$/mu.test(e)) faults.push(`${name}: every merge restarts its pull requests`);
    if (!/^ {6}time: "2[23]:\d\d"\n {6}timezone: Europe\/Berlin$/mu.test(e)) faults.push(`${name}: it does not run in its slot at night`);
    if (!/^ {4}open-pull-requests-limit: [0-3]\b/mu.test(e)) faults.push(`${name}: more than three of its pull requests may be open`);
    if (name === "npm" && !/^ {8}patterns: \["vitest", "@vitest\/\*"\]$/mu.test(e)) faults.push(`${name}: a new major of the test runner comes without its coverage part`);
    if (!/^ {8}applies-to: security-updates\n {8}patterns: \["\*"\]$/mu.test(e)) faults.push(`${name}: each security update is a pull request of its own`);
    if (name === "github-actions" && !/^ {8}patterns: \["github\/codeql-action\*"\]$/mu.test(e)) faults.push(`${name}: the parts of CodeQL come one by one, and each alone is red`);
    return faults;
  });
}

describe("dependabot", () => {
  it("takes no machine from our own work", () => {
    const text = read(".github/dependabot.yml");
    expect(dependabotFaults(text)).toEqual([]);
    expect(dependabotFaults("version: 2\nupdates: []\n")).toEqual(["it watches nothing"]);
    for (const [from, to, said] of [
      ["    rebase-strategy: disabled\n", "", "npm: every merge restarts its pull requests"],
      ["time: \"22:", "time: \"12:", "npm: it does not run in its slot at night"],
      ["open-pull-requests-limit: 3", "open-pull-requests-limit: 5", "npm: more than three of its pull requests may be open"],
      ['patterns: ["vitest", "@vitest/*"]', 'patterns: ["vitest"]', "npm: a new major of the test runner comes without its coverage part"],
      ["applies-to: security-updates", "applies-to: version-updates", "npm: each security update is a pull request of its own"],
      ['patterns: ["github/codeql-action*"]', 'patterns: ["github/codeql-action/init"]', "github-actions: the parts of CodeQL come one by one, and each alone is red"],
    ] as const) {
      expect(text, from).toContain(from);
      expect(dependabotFaults(text.replace(from, () => to))).toEqual([said]);
    }
  });
  it("proposes no TypeScript beyond typescript-eslint's peer range", () => {
    const lock = JSON.parse(read("package-lock.json")) as { packages: Record<string, { peerDependencies?: Record<string, string> }> };
    const peer = lock.packages["node_modules/typescript-eslint"]?.peerDependencies?.["typescript"] ?? "";
    const upper = /<(\d+\.\d+\.\d+)/u.exec(peer)?.[1];
    expect(upper).toBeDefined();
    expect(read(".github/dependabot.yml")).toContain(`versions: [">=${upper ?? ""}"]`);
  });

  it("proposes no lighthouse that brings the FSL-licensed sentry CLI, and the tree holds one that does not", () => {
    const npm = /^ {2}- package-ecosystem: npm\n((?: {4}.*\n|\n)+)/mu.exec(read(".github/dependabot.yml"))?.[1] ?? "";
    expect(npm).toContain('      - dependency-name: lighthouse\n        versions: [">=13.6.0"]\n');
    const lock = JSON.parse(read("package-lock.json")) as { packages: Record<string, { version?: string }> };
    const lighthouse = Object.entries(lock.packages).filter(([k]) => k.endsWith("node_modules/lighthouse"));
    expect(lighthouse.length).toBeGreaterThan(0);
    for (const [k, v] of lighthouse) expect(v.version, k).toMatch(/^13\.[0-5]\./u);
    expect(Object.keys(lock.packages).filter((k) => k.endsWith("node_modules/sentry"))).toEqual([]);
  });

  it("watches npm, the actions, the Dockerfile and the compose file", () => {
    const d = read(".github/dependabot.yml");
    for (const e of ["npm", "github-actions", "docker", "docker-compose"]) expect(d).toContain(`package-ecosystem: ${e}\n`);
  });

  it("proposes no PostgreSQL major for the stack's database: it moves with viafrei-database and production", () => {
    const compose = /^ {2}- package-ecosystem: docker-compose\n((?: {4}.*\n|\n)+)/mu.exec(read(".github/dependabot.yml"))?.[1] ?? "";
    expect(compose).toContain('      - dependency-name: postgis/postgis\n        update-types: ["version-update:semver-major"]\n');
  });
});

describe("release-please", () => {
  it("is the node release type of viafrei-web, counted from this repository's first commit before the move", () => {
    const c = JSON.parse(read("release-please-config.json")) as { "bootstrap-sha": string; packages: Record<string, { "release-type": string; "package-name": string }> };
    expect(c["bootstrap-sha"]).toMatch(/^[0-9a-f]{40}$/u);
    expect(c.packages["."]?.["release-type"]).toBe("node");
    expect(c.packages["."]?.["package-name"]).toBe("viafrei-web");
    const m = JSON.parse(read(".release-please-manifest.json")) as Record<string, string>;
    const pkg = JSON.parse(read("package.json")) as { version: string };
    expect(m["."]).toBe(pkg.version);
  });

  // The step's own shell text, run behind a stub gh: the manifest answer and the tag answer are planted.
  const tagStep = (): string => {
    const lines = read(".github/workflows/release-please.yml").split("\n");
    const at = lines.findIndex((l) => l.includes("- name: The released version has its tag"));
    const run = lines.findIndex((l, i) => i > at && l.trim() === "run: |");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(run).toBeGreaterThan(at);
    const indent = (lines[run + 1] ?? "").search(/\S/u);
    const body: string[] = [];
    for (const l of lines.slice(run + 1)) {
      if (l.trim() !== "" && l.search(/\S/u) < indent) break;
      body.push(l.slice(indent));
    }
    return body.join("\n");
  };
  const runTagStep = (manifest: string, tag: "found" | "missing" | "error"): { out: string; calls: string } => {
    const dir = mkdtempSync(join(tmpdir(), "rp-tag-"));
    const gh = join(dir, "gh");
    writeFileSync(gh, [
      "#!/usr/bin/env bash",
      `echo "$*" >> "${dir}/calls"`,
      `case "$*" in *release-please-manifest*) echo '{".":"${manifest}"}';;`,
      {
        found: "  *git/ref/tags*) echo abc;;",
        missing: "  *git/ref/tags*) echo 'gh: Not Found (HTTP 404)' >&2; exit 1;;",
        error: "  *git/ref/tags*) echo 'gh: Server Error (HTTP 500)' >&2; exit 1;;",
      }[tag],
      "esac",
    ].join("\n"));
    try {
      chmodSync(gh, 0o755);
      writeFileSync(join(dir, "step.sh"), tagStep());
      const outFile = join(dir, "out");
      writeFileSync(outFile, "");
      // The shell GitHub runs a `run:` step with.
      execFileSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", join(dir, "step.sh")], { env: { ...process.env, PATH: `${dir}:${process.env.PATH ?? ""}`, GITHUB_OUTPUT: outFile, GH_REPO: "o/r" }, stdio: "pipe" });
      return { out: readFileSync(outFile, "utf8"), calls: existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8") : "" };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("the first release is 0.1.0: release-please's own first version is 1.0.0 and bump-minor-pre-major never applies to it", () => {
    const c = JSON.parse(read("release-please-config.json")) as { packages: Record<string, Record<string, unknown>> };
    expect(c.packages["."]?.["initial-version"]).toBe("0.1.0");
  });

  it("builds the first release pull request from manifest 0.0.0 without waiting for a v0.0.0 tag", () => {
    const r = runTagStep("0.0.0", "missing");
    expect(r.out).toBe("tagged=true\n");
    expect(r.calls).not.toContain("git/ref/tags");
  });

  it("after a release, waits for that version's tag and builds once it exists", () => {
    expect(runTagStep("0.1.0", "missing").out).toBe("tagged=false\n");
    expect(runTagStep("0.1.0", "found").out).toBe("tagged=true\n");
  });

  it("a tag read that fails for another reason than 404 fails the step", () => {
    expect(() => runTagStep("0.1.0", "error")).toThrow();
  });
});

describe("the names of a night's steps say whether a red one is a finding (scripts/night.sh, BROKEN)", () => {
  const broken = new RegExp((/^BROKEN="(.*)"$/mu.exec(read("scripts/night.sh"))?.[1] ?? "(no BROKEN)").replaceAll("\\$", "$").replace("$REPORT_STEP", "Close the issue"), "u");
  const steps = readdirSync(join(REPO, ".github", "workflows")).filter((f) => f.endsWith("-nightly.yml")).flatMap((f) => text(f).split(/^ {6}- /mu).slice(1).map((s) => {
    const uses = /^(?: {8})?uses: ([^@\s]+)/mu.exec(s)?.[1] ?? "";
    return { where: `${f}: ${/^(?: {8})?name: (.*)$/mu.exec(s)?.[1] ?? `Run ${uses}`}`, name: /^(?: {8})?name: (.*)$/mu.exec(s)?.[1] ?? `Run ${uses}`, uses, text: s };
  }));
  it("an image that does not build is one, an upload that fails is none", () => {
    const of = (action: string): typeof steps => steps.filter((s) => s.uses === action);
    expect(of("docker/build-push-action")).toEqual([]);
    // the registry and npm are asked inside the build: again.sh asks them again, so that one missing answer is no finding
    const builds = steps.filter((s) => s.text.includes("docker buildx build"));
    expect(builds.length).toBeGreaterThan(0);
    expect(builds.filter((s) => broken.test(s.name) || !s.text.includes("scripts/again.sh docker buildx build")).map((s) => s.where)).toEqual([]);
    expect(of("actions/upload-artifact").length).toBeGreaterThan(0);
    expect(of("actions/upload-artifact").filter((s) => !broken.test(s.name)).map((s) => s.where)).toEqual([]);
  });
});

describe("release-please.yml makes the page dates of its pull request", () => {
  const rp = text("release-please.yml");
  it("in a job that may write nothing, on the release branch, and commits them before CI is let run", () => {
    const dates = job(rp, "dates");
    expect(dates).toContain("    permissions:\n      contents: read\n    steps:\n");
    // main's code over main's pages: nothing of the branch but its map is read, and nothing of it runs
    expect(dates).not.toMatch(/^ +ref:/mu);
    expect(dates).not.toMatch(/git (?:checkout|switch|fetch)|gh pr checkout/u);
    expect(dates.match(/ref=\$BRANCH/gu)).toHaveLength(1);
    expect(dates).toContain("lastmod.ts --check-fresh\n");
    const approve = job(rp, "approve");
    expect(approve).toContain("    needs: [release-please, dates]\n");
    // it holds the right to write, so it checks out main, never the branch
    expect(approve).not.toMatch(/^ {10}ref:/mu);
    expect(approve).toContain("          path: ${{ runner.temp }}/dates");
    expect(approve).toContain("      - name: Approve CI and Security on the release pull request\n        if: ${{ !cancelled() }}\n");
    expect(approve.indexOf("scripts/commit-lastmod.sh")).toBeGreaterThan(0);
    expect(approve.indexOf("scripts/commit-lastmod.sh")).toBeLessThan(approve.indexOf("scripts/approve-release-runs.sh"));
    // a commit GitHub started no run for: the pull request is opened anew, and its runs are waited for once more
    expect(approve).toMatch(/if \[\[ \$rc == 3 \]\]; then\n +scripts\/reopen-release-pr\.sh "\$BRANCH"\n +rc=0; scripts\/approve-release-runs\.sh "\$BRANCH" \|\| rc=\$\?\n/u);
  });

  /** The step that names the open release pull request, run behind a gh that answers PULLS to its own filter. */
  function proposal(pulls: object[]): { code: number | null; out: string } {
    const dir = mkdtempSync(join(tmpdir(), "vf-proposal-"));
    try {
      const step = rp.slice(rp.indexOf("        id: proposal\n"));
      const code = step.slice(step.indexOf("        run: |\n") + "        run: |\n".length, step.indexOf("\n\n"));
      writeFileSync(join(dir, "pulls.json"), JSON.stringify(pulls));
      writeFileSync(join(dir, "gh"), `#!/usr/bin/env bash\nwhile [[ $1 != --jq ]]; do shift; done\njq -r "$2" "${dir}/pulls.json"\n`);
      chmodSync(join(dir, "gh"), 0o755);
      writeFileSync(join(dir, "step.sh"), code.replace(/^ {10}/gmu, ""));
      const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", join(dir, "step.sh")], { env: { ...process.env, PATH: `${dir}:${process.env.PATH ?? ""}`, GH_REPO: "o/r", GITHUB_OUTPUT: join(dir, "out") }, encoding: "utf8" });
      return { code: r.status, out: existsSync(join(dir, "out")) ? readFileSync(join(dir, "out"), "utf8") : "" };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  it("for the release pull request that is open, whether this run changed it or not", () => {
    for (const name of ["dates", "approve"]) expect(job(rp, name)).toMatch(/^ {4}if: .*needs\.release-please\.outputs\.proposal != ''/mu);
    expect(job(rp, "release-please")).toContain("      proposal: ${{ steps.proposal.outputs.branch }}\n");
    const pull = (ref: string, login = "github-actions[bot]", repo = "o/r"): object => ({ head: { ref, repo: { full_name: repo } }, user: { login } });
    const BRANCH = "release-please--branches--main--components--viafrei-web";
    expect(proposal([pull("feat/x"), pull(BRANCH)])).toEqual({ code: 0, out: `branch=${BRANCH}\n` });
    // none, another person's, a fork's
    expect(proposal([pull("feat/x"), pull(BRANCH, "someone"), pull(BRANCH, undefined, "someone/r")])).toEqual({ code: 0, out: "branch=\n" });
    // two of them, or one of another branch than main: no guess
    for (const refs of [[BRANCH, `${BRANCH}-2`], ["release-please--branches--next"]]) expect(proposal(refs.map((r) => pull(r))), refs.join()).toEqual({ code: 1, out: "" });
  });
});

describe("release-please.yml creates the annotated tag and reads it back", () => {
  const SHA = "f".repeat(40);
  // The step's own shell text (its `run:` block), run behind a stub gh; `lag` read-backs of the new ref answer 404 first.
  const createStep = (): string => {
    const lines = read(".github/workflows/release-please.yml").split("\n");
    const at = lines.findIndex((l) => l.includes("- name: Create the annotated tag"));
    const run = lines.findIndex((l, i) => i > at && l.trim() === "run: |");
    expect(at).toBeGreaterThanOrEqual(0);
    const indent = (lines[run + 1] ?? "").search(/\S/u);
    const body: string[] = [];
    for (const l of lines.slice(run + 1)) {
      if (l.trim() !== "" && l.search(/\S/u) < indent) break;
      body.push(l.slice(indent));
    }
    return body.join("\n");
  };
  const runCreate = (lag: number, opts: { exists?: boolean; noise?: boolean } = {}): { status: number | null; out: string; calls: string } => {
    const dir = mkdtempSync(join(tmpdir(), "rp-create-"));
    writeFileSync(join(dir, "gh"), [
      "#!/usr/bin/env bash",
      `d="${dir}"`,
      'echo "$*" >> "$d/calls"',
      ...(opts.exists === true ? ['touch "$d/made"'] : []),
      ...(opts.noise === true ? ['echo "A new release of gh is available" >&2'] : []),
      'case "$*" in',
      '  *"-X POST"*git/tags*) echo obj1;;',
      '  *"-X POST"*git/refs*) touch "$d/made";;',
      '  *git/ref/tags*)',
      '    [ -e "$d/made" ] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }',
      '    n=$(cat "$d/n" 2>/dev/null || echo 0); echo $((n + 1)) > "$d/n"',
      `    [ "$n" -ge ${String(lag)} ] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }`,
      "    echo tag;;",
      `  *git/tags/obj1*) echo ${SHA};;`,
      "esac",
    ].join("\n"));
    try {
      chmodSync(join(dir, "gh"), 0o755);
      writeFileSync(join(dir, "step.sh"), createStep());
      const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", join(dir, "step.sh")], {
        env: { ...process.env, PATH: `${dir}:${process.env.PATH ?? ""}`, GH_REPO: "o/r", TAG: "v9.9.9", SHA, GITHUB_STEP_SUMMARY: join(dir, "summary"), READBACK_ATTEMPTS: "3", READBACK_PAUSE_S: "0" },
        encoding: "utf8",
      });
      const calls = existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8") : "";
      return { status: r.status, out: r.stdout + r.stderr, calls };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("a new ref that answers 404 for a moment is read again, and the step passes (v0.11.3: one 404 failed it)", () => {
    expect(runCreate(0).status).toBe(0);
    const late = runCreate(2);
    expect(late.status, late.out).toBe(0);
    expect(late.out).toContain("read-back 1 of 3");
  });

  it("a ref still unread after every attempt fails the step, logging each answer and naming the last", () => {
    const r = runCreate(3);
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("read-back 3 of 3: gh: Not Found (HTTP 404)");
    expect(r.out).toContain("is not an annotated tag (read back: gh: Not Found (HTTP 404))");
  });

  it("a notice gh writes to stderr beside a good answer does not refuse the tag", () => {
    const r = runCreate(0, { noise: true });
    expect(r.status, r.out).toBe(0);
  });

  it("a tag that exists already is refused and never moved: nothing is created", () => {
    const r = runCreate(0, { exists: true });
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("exists already");
    expect(r.calls).not.toContain("-X POST");
  });

  it("the attempts and the pause are the step's named settings", () => {
    const step = read(".github/workflows/release-please.yml");
    expect(step).toMatch(/READBACK_ATTEMPTS: "\d+"/u);
    expect(step).toMatch(/READBACK_PAUSE_S: "\d+"/u);
  });
});
