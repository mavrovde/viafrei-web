/**
 * The workflows hold to what this repository promises about them (viafrei-web#2; the claims
 * viafrei-database's test/workflows.test.ts holds, for the ones that apply here).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

/** The action pins of viafrei-database main (a92153a) and viafrei-api main (23b3f24), newest where they differ. */
const SIBLING_PINS: Record<string, string> = {
  "actions/attest-build-provenance": "4d101475d8b20a2381f78447822ac1eab6504dd8",
  "actions/checkout": "3d3c42e5aac5ba805825da76410c181273ba90b1",
  "actions/dependency-review-action": "bbc44d14a204704ccc493733616cd1e93a0321ec",
  "actions/download-artifact": "9000827ccba6bdab643e8b6fd33ac0654aef8333",
  "actions/setup-node": "949feb2413d6458794dcd2491c4babbbce0c15c1",
  "actions/upload-artifact": "cf430e030ddbb5b0abf93d22962f4752f3646cd9",
  "anchore/sbom-action": "dfcb83b97731532d72be422cbc51ee64adb6fd56",
  "docker/build-push-action": "c3c9e263c25d99ce0380d002d59b67737d91b0dc",
  "docker/login-action": "8aa5831fb8d48d8f76594c7ddde61ae58019f550",
  "docker/setup-buildx-action": "f87e5991a6d7451dcb8d9637bfbc97413f497069",
  "docker/setup-qemu-action": "99012661954931238ded8c8b007157a8430204e1",
  // v4.39.5, newer than the sibling pins at v4.39.3.
  "github/codeql-action/analyze": "915412ff23e8b7659517e607487dbeae018f2934",
  "github/codeql-action/init": "915412ff23e8b7659517e607487dbeae018f2934",
  "github/codeql-action/upload-sarif": "915412ff23e8b7659517e607487dbeae018f2934",
  "googleapis/release-please-action": "45996ed1f6d02564a971a2fa1b5860e934307cf7",
  // v2.6.0, newer than the sibling pins at v2.5.0.
  "ossf/scorecard-action": "23f22cd43608bae7a1f1fa2603d7314dee9538a5",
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

/** One `NAME: value` env line of a job's text. */
const envOf = (jobText: string, name: string): string => new RegExp(`^ +${name}: (.*)$`, "mu").exec(jobText)?.[1] ?? "";

/**
 * Every promise of the SNYK_DISABLED switch, against the two files' texts; [] when all hold.
 * The switch takes 'true' only (in any case, as GitHub compares strings): unset ('' in GitHub's
 * vars context), 'false' or anything else leaves Snyk on, exactly as before the switch.
 */
const snykSwitchFaults = (sn: string, r: string): string[] => {
  const out: string[] = [];
  const on = (v: string): boolean => v.toLowerCase() === "true";
  const runs = (label: string, cond: string, ctx: Record<string, ExprValue>, want: boolean, about: string): void => {
    try {
      const got = cond === "" ? true : Boolean(evalExpr(cond, ctx));
      if (got !== want) out.push(`${label} runs=${String(got)} with ${about}`);
    } catch (e) {
      out.push(`${label}: ${(e as Error).message}`);
    }
  };
  const switches = ["", "true", "false", "TRUE", "1"];
  for (const v of switches) {
    const ctx = { "vars.SNYK_DISABLED": v, "inputs.ref": "", "github.ref": "refs/heads/main" };
    runs("snyk.yml's snyk job", jobIf(job(sn, "snyk")), ctx, !on(v), `SNYK_DISABLED='${v}'`);
    runs("snyk.yml's switched-off job", jobIf(job(sn, "switched-off")), ctx, on(v), `SNYK_DISABLED='${v}'`);
  }
  const off = job(sn, "switched-off");
  if (!off.includes('echo "::warning::Snyk was skipped by the switch') || !off.includes('>> "$GITHUB_STEP_SUMMARY"')) {
    out.push("snyk.yml's switched-off job does not say in the run log and the summary that Snyk was skipped by the switch");
  }
  const snykIf = jobIf(job(r, "snyk"));
  const publishIf = jobIf(job(r, "publish"));
  const page = job(r, "release-page");
  const pub = job(r, "publish");
  for (const v of switches) {
    for (const skip of [null, false, true]) {
      const about = `SNYK_DISABLED='${v}', skip_snyk=${String(skip)}`;
      const base: Record<string, ExprValue> = {
        "vars.SNYK_DISABLED": v, "inputs.skip_snyk": skip, "needs.gate.outputs.publish": "true", "needs.gate.result": "success", "needs.web.result": "success",
      };
      const off2 = on(v) || skip === true;
      runs("release.yml's snyk job", snykIf, base, !off2, about);
      for (const result of ["success", "failure", "cancelled", "skipped"]) {
        const ctx = { ...base, "needs.snyk.result": result };
        const want = result === "success" || (result === "skipped" && off2);
        try {
          const got = Boolean(evalExpr(publishIf, ctx));
          if (got !== want) out.push(`publish runs=${String(got)} with ${about}, snyk ${result}`);
        } catch (e) {
          out.push(`publish: ${(e as Error).message}`);
        }
      }
      const by = (cond: string): string => {
        try {
          return String(evalExpr(cond, base) ?? "");
        } catch (e) {
          return `(${(e as Error).message})`;
        }
      };
      const wantBy = skip === true ? "the skip_snyk dispatch input" : on(v) ? "the repository variable SNYK_DISABLED" : "";
      const gotPage = by(envOf(page, "SNYK_SKIPPED_BY"));
      if (gotPage !== wantBy) out.push(`the release page's SNYK_SKIPPED_BY is '${gotPage}' with ${about}`);
      if (off2) {
        const gotRun = by(envOf(pub, "SKIPPED_BY"));
        if (gotRun !== wantBy) out.push(`publish's warning names '${gotRun}' with ${about}`);
      }
    }
  }
  if (!page.includes("            if [[ -n $SNYK_SKIPPED_BY ]]; then\n              printf '## Snyk\\n\\nSnyk was skipped by %s:")) out.push("the release page does not print SNYK_SKIPPED_BY");
  if (!pub.includes("      - name: Snyk was skipped, by the input or the switch\n        if: needs.snyk.result == 'skipped'\n") || !pub.includes('echo "::warning::Snyk was skipped by $SKIPPED_BY;')) {
    out.push("publish does not warn in the run log that Snyk was skipped");
  }
  return out;
};

describe("the workflows", () => {
  it("are the six this repository runs", () => {
    expect(files).toEqual(["ci.yml", "release-please.yml", "release.yml", "scorecard.yml", "security.yml", "snyk.yml"]);
  });

  it("pin every action by a full commit sha, with its version beside it, and the sha the siblings pin", () => {
    let n = 0;
    for (const f of files) {
      for (const line of text(f).split("\n")) {
        const m = /^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/u.exec(line);
        if (m === null) continue;
        // a workflow of this repository, called by its path, is pinned by the commit that runs it
        if ((m[1] ?? "").startsWith("./.github/workflows/")) continue;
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
    // every mirror.gcr.io reference of these four images, each pinned by digest (trivy's database, also
    // read from mirror.gcr.io, is data trivy fetches by its own tag, not an image run)
    const pinned = ["zaproxy/zap-stable", "postgis/postgis", "moby/buildkit", "tonistiigi/binfmt"];
    const refs = [...all.matchAll(/(?:^|[\s="])(mirror\.gcr\.io\/([\w.-]+\/[\w.-]+)(?::[\w.-]+)?)(@sha256:[0-9a-f]{64})?/gmu)].filter((r) => pinned.includes(r[2] ?? ""));
    for (const r of refs) expect(r[3], `${r[1] ?? ""} is not pinned by digest`).toBeDefined();
    for (const repo of pinned) expect(refs.some((r) => r[2] === repo), `${repo} is used nowhere`).toBe(true);
    const from = [...read("Dockerfile").matchAll(/^FROM (?:--platform=\S+ )?(\S+)/gmu)].map((m) => m[1] ?? "");
    expect(from.length).toBe(3); // the default carry stage (viafrei-web#36), the build, the runtime
    expect(new Set(from).size, "every stage is the one pinned node").toBe(1);
    for (const f of from) expect(f).toMatch(/^mirror\.gcr\.io\/library\/node:[\w.-]+@sha256:[0-9a-f]{64}$/u);
    // The build stage runs natively; under QEMU the arm64 build overran the publish limit (v0.1.0).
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
    const t = text("security.yml");
    const job = t.slice(t.indexOf("\n  gitleaks:\n"), t.indexOf("\n  gitleaks:\n") + t.slice(t.indexOf("\n  gitleaks:\n") + 1).search(/\n {2}[\w-]+:\n/u) + 1);
    expect(job).toContain("fetch-depth: 0");
    expect(job).not.toMatch(/git fetch/u);
    expect(job).toContain('git cat-file -e "$PR_BASE^{commit}" ||');
    const shallow = job.indexOf('[ "$(git rev-parse --is-shallow-repository)" != false ]');
    expect(shallow).toBeGreaterThan(-1);
    expect(shallow).toBeLessThan(job.indexOf('"$gitleaks" git .'));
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

  it("save CI minutes: no schedule but Snyk's weekly one, prose skips every job but one, heavy steps at a minor only", () => {
    for (const f of files) {
      if (f !== "snyk.yml") expect(text(f), `${f} has a schedule`).not.toMatch(/^\s+schedule:/mu);
      expect(text(f), `${f} runs on a push to any branch`).not.toMatch(/^ {2}push:\n(?! {4}(branches: \[main\]|tags:))/mu);
    }
    const minor = "github.event_name == 'workflow_dispatch' || (startsWith(github.head_ref, 'release-please--') && endsWith(github.event.pull_request.title, '.0'))";
    const releasePush = "github.event_name != 'push' || startsWith(github.event.head_commit.message, 'chore: release ')";
    const code = "needs.changes.outputs.code == 'true'";
    for (const f of ["ci.yml", "security.yml"]) {
      const t = text(f);
      // no workflow-level filter: a skipped workflow never reports its required checks (a merge would need the bypass)
      expect(t, `${f}: a workflow-level paths filter`).not.toMatch(/^\s+paths(-ignore)?:/mu);
      expect(t, `${f}: the changes job`).toContain('  changes:\n    name: Changes (code, or prose only)\n');
      // the base's copy judges; the pull request's own copy only when the base has none (the bootstrap)
      expect(t).toContain('if git show "$PR_BASE:scripts/changes.sh" > "$RUNNER_TEMP/changes.sh" 2> /dev/null; then');
      expect(t).toContain('code="$(CHANGES_ROOT="$PWD" bash "$judge" "$PR_BASE" "$PR_HEAD")" ;;');
      expect(t).toContain('push) code="$(bash scripts/changes.sh "$BEFORE" "$AFTER")" ;;');
      expect(t).toContain("*) code=true ;;");
      expect(t).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
      // every other job needs the changes job and runs only on code
      const jobs = [...t.matchAll(/^ {2}([a-z-]+):\n((?: {4}.*\n|\n)+?)(?= {4}runs-on:)/gmu)];
      expect(jobs.length, `${f}: jobs read`).toBeGreaterThan(4);
      for (const [, name, head] of jobs) {
        if (name === "changes") continue;
        expect(head, `${f} ${name ?? ""}: needs changes`).toMatch(/^ {4}needs: (changes|\[changes, [a-z]+\])$/mu);
        const cond = (/^ {4}if: (.+)$/mu.exec(head ?? "")?.[1] ?? "").replace(/^"/u, "");
        expect(cond.startsWith(code), `${f} ${name ?? ""}: runs only on code (${cond})`).toBe(true);
      }
      expect(t).toContain(`${code} && (${releasePush})`);
    }
    const ci = text("ci.yml");
    // the catalogue parity mutants: four shards and their fan-in, at a minor only (test/i18n-mutation.test.ts cuts them)
    const shards = job(ci, "mutants");
    expect(shards).toContain(`    if: "${code} && (${releasePush}) && (${minor})"\n`);
    expect(shards).toMatch(/\n {4}strategy:\n {6}fail-fast: false\n {6}matrix:\n {8}shard: \[1, 2, 3, 4\]\n/u);
    expect(shards).toContain('        run: bash scripts/web-i18n-mutation.sh --shard "$SHARD/4"\n');
    const fanIn = job(ci, "mutation");
    expect(fanIn).toContain("    needs: [changes, mutants]\n");
    expect(fanIn).toContain(`    if: "${code} && !cancelled() && (${releasePush}) && (${minor})"\n`);
    expect(fanIn).toContain("          SHARDS: ${{ needs.mutants.result }}\n");
    expect(fanIn).toContain("[[ $SHARDS == success ]] ||");
    for (const j of [shards, fanIn]) expect(j).not.toContain("continue-on-error");
    expect(ci.split("scripts/web-i18n-mutation.sh").length - 1, "the mutants run in the shard jobs alone").toBe(2);
    const prc = JSON.parse(read("release-please-config.json")) as { "pull-request-title-pattern": string };
    expect(prc["pull-request-title-pattern"], "the release-push condition reads the release commit by this title").toBe("chore: release ${version}");
    expect(text("scorecard.yml")).toMatch(/\non:\n(?:\s*#[^\n]*\n)*\s+workflow_dispatch:\n\n/u);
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
    // Dependency review runs on pull requests only, and the catalogue parity mutants on a minor's release pull
    // request or a dispatch only, so a release's push run never has either
    const pullOnly = ["Dependency review", "Catalogue parity mutants"];
    for (const c of pullOnly) expect(required).toContain(c);
    expect([...new Set(Object.values(REQUIRED_JOBS).flat())].sort()).toEqual(required.filter((c) => !pullOnly.includes(c)).sort());
    // the mutants' fan-in never runs on a push: its if: asks for a dispatch or a release-please pull request
    const fanInIf = /\n {2}mutation:\n[\s\S]*?\n {4}if: "([^"\n]+)"/u.exec(read(".github/workflows/ci.yml"))?.[1] ?? "";
    expect(fanInIf).toContain("&& (github.event_name == 'workflow_dispatch' || (startsWith(github.head_ref, 'release-please--') && endsWith(github.event.pull_request.title, '.0')))");
    // the Changes job gates every other job of both workflows, so both runs must carry it
    for (const jobs of Object.values(REQUIRED_JOBS)) expect(jobs).toContain("Changes (code, or prose only)");
    for (const [wf, jobs] of Object.entries(REQUIRED_JOBS)) {
      const names = [...read(wf).matchAll(/^ {4}name: (.+)$/gmu)].map((m) => (m[1] ?? "").trim());
      for (const j of jobs) expect(names, `${wf}: ${j}`).toContain(j);
    }
  });

  it("pull the private viafrei-app only for the carry pin, with GHCR_READ_TOKEN behind a check that the secret is set", () => {
    const ci = text("ci.yml");
    // the Stack job alone: `pins.sh check` reads the private carry pin; the suite jobs read recordings (viafrei-web#53)
    const logins = ci.split("docker/login-action@").length - 1;
    expect(logins).toBe(1);
    expect(job(ci, "stack")).toContain("password: ${{ secrets.GHCR_READ_TOKEN }}");
    expect(ci.split("password: ${{ secrets.GHCR_READ_TOKEN }}").length - 1).toBe(logins);
    expect(ci.split("- name: GHCR_READ_TOKEN must be set").length - 1).toBe(logins);
    expect(ci, "a job asks for packages it no longer reads").not.toMatch(/packages: read/u);
    expect(ci).not.toContain("Manage Actions access");
    // release.yml pushes and reads this repository's own image: there GITHUB_TOKEN is right; the
    // publish job's carry (viafrei-web#36) alone pulls the private viafrei-app, with GHCR_READ_TOKEN
    // behind the same check, and the publish job logs in again to push
    const r = text("release.yml");
    expect(r.split("password: ${{ secrets.GITHUB_TOKEN }}").length - 1).toBe(4);
    expect(r.split("password: ${{ secrets.GHCR_READ_TOKEN }}").length - 1).toBe(1);
    expect(r.split("- name: GHCR_READ_TOKEN must be set").length - 1).toBe(1);
    const pub = job(r, "publish");
    expect(pub.indexOf("- name: GHCR_READ_TOKEN must be set")).toBeLessThan(pub.indexOf("password: ${{ secrets.GHCR_READ_TOKEN }}"));
    expect(pub.indexOf("password: ${{ secrets.GHCR_READ_TOKEN }}")).toBeLessThan(pub.indexOf("scripts/carry-previous.sh"));
    expect(pub).toContain("WEB_ASSETS_PREVIOUS=${{ steps.carry.outputs.refs }}");
    for (const id of ["web-e2e", "web-judge", "web-visual"]) {
      const web = job(r, id);
      // the browser jobs read recordings of the retired app, never the app (viafrei-web#53)
      expect(web, id).not.toContain("GHCR_READ_TOKEN");
      expect(web, id).not.toContain("docker/login-action@");
    }
  });

  // Owner 2026-11-15: Snyk weekly on main and once per release, never on a pull request or a push.
  it("run Snyk weekly on main and once per release, before publish, never on a pull request or a push", () => {
    const sn = text("snyk.yml");
    expect(sn).toMatch(/^ {2}schedule:\n {4}- cron: "17 5 \* \* 1"/mu);
    expect(sn).toMatch(/^ {2}workflow_call:\n/mu);
    expect(sn).not.toMatch(/^ {2}(pull_request|push):/mu);
    // anything but a call from release.yml runs on main only, and refuses (exit 2) rather than skipping
    expect(sn).toContain("elif [[ $GITHUB_REF != refs/heads/main ]]; then");
    expect(sn).toContain("./snyk test --all-projects --severity-threshold=high");
    for (const f of files) if (f !== "snyk.yml") expect(text(f), `${f} runs the Snyk CLI`).not.toMatch(/snyk test/u);
    const r = text("release.yml");
    expect(r).toMatch(/\n {2}snyk:\n {4}name: Snyk \(dependencies\)\n {4}needs: gate\n {4}if: needs\.gate\.outputs\.publish == 'true' && inputs\.skip_snyk != true && vars\.SNYK_DISABLED != 'true'\n[\s\S]*? {4}uses: \.\/\.github\/workflows\/snyk\.yml\n {4}with:\n {6}ref: \$\{\{ needs\.gate\.outputs\.commit \}\}/u);
    expect(r).toMatch(/\n {2}publish:\n {4}name: [^\n]+\n {4}needs: \[gate, web, snyk\]\n/u);
    // Snyk may be left out only by the skip_snyk dispatch input, off by default, or the SNYK_DISABLED switch; publish still needs the web job.
    expect(r).toMatch(/\n {6}skip_snyk:\n {8}description: [^\n]+\n {8}type: boolean\n {8}default: false\n/u);
    expect(r).toContain("${{ !cancelled() && needs.gate.result == 'success' && needs.gate.outputs.publish == 'true' && needs.web.result == 'success' &&");
    expect(r).toContain("(needs.snyk.result == 'success' || ((inputs.skip_snyk == true || vars.SNYK_DISABLED == 'true') && needs.snyk.result == 'skipped')) }}");
  });

  // Owner 2026-12-10, SNYK_TOKEN expired: the repository variable SNYK_DISABLED = 'true' switches Snyk off.
  // The job conditions are EVALUATED for every state of the switch and the skip_snyk input, then each
  // planted fault must be reported, so the checks can say no.
  it("switch Snyk off by SNYK_DISABLED alone: skipped, publish proceeds on that skip, a failed Snyk still blocks, the run and page say so", () => {
    expect(snykSwitchFaults(text("snyk.yml"), text("release.yml"))).toEqual([]);
  });

  it("report each planted fault of the Snyk switch", () => {
    const sn = text("snyk.yml");
    const r = text("release.yml");
    const plant = (t: string, from: string, to: string): string => {
      expect(t, `the planted text ${from}`).toContain(from);
      return t.replace(from, to);
    };
    const cases: [string, string, string, string][] = [
      ["the release's snyk job ignores the switch", "release.yml's snyk job runs=true with SNYK_DISABLED='true'", sn,
        plant(r, " && inputs.skip_snyk != true && vars.SNYK_DISABLED != 'true'\n", " && inputs.skip_snyk != true\n")],
      ["publish refuses the switch's skip", "publish runs=false with SNYK_DISABLED='true', skip_snyk=null, snyk skipped", sn,
        plant(r, "(inputs.skip_snyk == true || vars.SNYK_DISABLED == 'true') && needs.snyk.result == 'skipped'", "inputs.skip_snyk == true && needs.snyk.result == 'skipped'")],
      ["publish passes any skip", "publish runs=true with SNYK_DISABLED='', skip_snyk=null, snyk skipped", sn,
        plant(r, "(inputs.skip_snyk == true || vars.SNYK_DISABLED == 'true') && needs.snyk.result == 'skipped'", "needs.snyk.result == 'skipped'")],
      ["publish passes a failed Snyk under the switch", "publish runs=true with SNYK_DISABLED='true', skip_snyk=null, snyk failure", sn,
        plant(r, "(needs.snyk.result == 'success' || ((inputs.skip_snyk", "(needs.snyk.result != 'skipped' || vars.SNYK_DISABLED == 'true' || ((inputs.skip_snyk")],
      ["the switch read as any value", "publish runs=true with SNYK_DISABLED='false', skip_snyk=null, snyk skipped", sn,
        plant(r, "|| vars.SNYK_DISABLED == 'true') && needs.snyk.result == 'skipped'", "|| vars.SNYK_DISABLED != '') && needs.snyk.result == 'skipped'")],
      ["the skip_snyk input lost", "publish runs=false with SNYK_DISABLED='', skip_snyk=true, snyk skipped", sn,
        plant(r, "((inputs.skip_snyk == true || vars.SNYK_DISABLED == 'true') && needs.snyk.result == 'skipped')", "(vars.SNYK_DISABLED == 'true' && needs.snyk.result == 'skipped')")],
      ["the weekly scan ignores the switch", "snyk.yml's snyk job runs=true with SNYK_DISABLED='true'", plant(sn, "    if: vars.SNYK_DISABLED != 'true'\n", ""), r],
      ["the weekly scan off for good", "snyk.yml's snyk job runs=false with SNYK_DISABLED=''", plant(sn, "    if: vars.SNYK_DISABLED != 'true'\n", "    if: vars.SNYK_DISABLED == 'never'\n"), r],
      ["the switched-off job silent", "snyk.yml's switched-off job runs=false with SNYK_DISABLED='true'", plant(sn, "    if: vars.SNYK_DISABLED == 'true'\n", "    if: vars.SNYK_DISABLED == 'yes'\n"), r],
      ["the switched-off job on every run", "snyk.yml's switched-off job runs=true with SNYK_DISABLED=''", plant(sn, "    if: vars.SNYK_DISABLED == 'true'\n", ""), r],
      ["no warning in the run log", "snyk.yml's switched-off job does not say", plant(sn, "echo \"::warning::Snyk was skipped by the switch", "echo \"Snyk was skipped by the switch"), r],
      ["the page does not name the switch", "the release page's SNYK_SKIPPED_BY is '' with SNYK_DISABLED='true'", sn,
        plant(r, "          SNYK_SKIPPED_BY: ${{ inputs.skip_snyk == true && 'the skip_snyk dispatch input' || vars.SNYK_DISABLED == 'true' && 'the repository variable SNYK_DISABLED' || '' }}",
          "          SNYK_SKIPPED_BY: ${{ inputs.skip_snyk == true && 'the skip_snyk dispatch input' || '' }}")],
      ["the page drops the note", "the release page does not print SNYK_SKIPPED_BY", sn,
        plant(r, "            if [[ -n $SNYK_SKIPPED_BY ]]; then\n", "            if false; then\n")],
      ["publish's warning dropped", "publish does not warn", sn,
        plant(r, "          echo \"::warning::Snyk was skipped by $SKIPPED_BY;", "          echo \"Snyk was skipped by $SKIPPED_BY;")],
    ];
    for (const [label, want, s1, r1] of cases) expect(snykSwitchFaults(s1, r1).join("; "), label).toContain(want);
  });

  // The guard step's own shell text, run in both directions with the shell GitHub runs a step with.
  const snykGuard = (refIn: string, ref: string): number => {
    const lines = text("snyk.yml").split("\n");
    const at = lines.findIndex((l) => l.includes("- name: The run scans main or a release's commit"));
    const run = lines.findIndex((l, i) => i > at && l.trim() === "run: |");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(run).toBeGreaterThan(at);
    const indent = (lines[run + 1] ?? "").search(/\S/u);
    const body: string[] = [];
    for (const l of lines.slice(run + 1)) {
      if (l.trim() !== "" && l.search(/\S/u) < indent) break;
      body.push(l.slice(indent));
    }
    const dir = mkdtempSync(join(tmpdir(), "snyk-guard-"));
    try {
      writeFileSync(join(dir, "step.sh"), body.join("\n"));
      return spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", join(dir, "step.sh")], { env: { ...process.env, REF_IN: refIn, GITHUB_REF: ref }, stdio: "pipe" }).status ?? -1;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("refuse a Snyk run on any branch but main unless release.yml passed a commit, by running the guard", () => {
    const sha = "0123456789abcdef0123456789abcdef01234567";
    expect(snykGuard("", "refs/heads/feature")).toBe(2);
    expect(snykGuard("", "refs/heads/main")).toBe(0);
    expect(snykGuard(sha, "refs/tags/v0.1.0")).toBe(0);
    expect(snykGuard("main", "refs/tags/v0.1.0")).toBe(2);
    expect(snykGuard(`${sha}0`, "refs/heads/main")).toBe(2);
    const sn = text("snyk.yml");
    // the called run checks out the commit release.yml passed, not main's tip
    expect(sn).toContain("          ref: ${{ inputs.ref || github.sha }}\n");
    // a dispatch takes no input, so it cannot hand the guard a commit
    expect(sn).toMatch(/^ {2}workflow_dispatch:\n {2}workflow_call:\n/mu);
    expect(sn).toContain([
      "        run: |",
      "          mkdir -p sarif",
      "          ./snyk test --all-projects --severity-threshold=high --sarif-file-output=sarif/snyk.sarif",
      "      - name: Upload SARIF to code scanning",
    ].join("\n"));
    expect(text("release.yml")).toContain("    secrets:\n      SNYK_TOKEN: ${{ secrets.SNYK_TOKEN }}\n\n");
    for (const f of files) expect(text(f), `${f} inherits every secret`).not.toMatch(/secrets:\s*inherit/u);
    // a failed scan is a failed run, at step or job level
    expect(sn, "snyk.yml carries continue-on-error").not.toContain("continue-on-error");
    // release.yml is the one caller
    for (const f of files) if (f !== "release.yml") expect(text(f), `${f} references workflows/snyk.yml`).not.toContain("workflows/snyk.yml");
    // a called run's SARIF is uploaded only when it is about the commit code scanning files it under
    expect(sn).toContain([
      "      - name: Upload SARIF to code scanning",
      "        # A called run scans another commit than the caller's github.sha; its findings are",
      "        # uploaded only when they belong to the commit code scanning files them under.",
      "        if: always() && hashFiles('sarif/snyk.sarif') != '' && (inputs.ref == '' || inputs.ref == github.sha)",
      "",
    ].join("\n"));
  });

  it("run the browser suite once per release: release.yml's browser jobs, whose fan-in publish needs, and no CI job", () => {
    const ci = text("ci.yml");
    expect(ci, "ci.yml has a web job").not.toMatch(/^ {2}web(?:-e2e|-judge)?:$/mu);
    expect(ci, "ci.yml names the Web job").not.toContain("Web (the site shell, built and judged)");
    for (const s of ["web:e2e", "web:browsers", "web:build", "web:budget", "web:lighthouse", "web:latency", "web:visual"]) {
      for (const f of files.filter((x) => x !== "release.yml")) expect(text(f), `${f} runs ${s}`).not.toContain(`npm run ${s}`);
    }
    const r = text("release.yml");
    const when = "    if: needs.gate.outputs.publish == 'true' || needs.gate.outputs.browser == 'true'\n";
    // the three browser jobs: same start, contents: read and nothing else, no npm cache, the gate's commit
    const setup = ["npm run pinned", "npm run web:browsers", "npm run web:build"];
    for (const id of ["web-e2e", "web-judge", "web-visual"]) {
      const w = job(r, id);
      expect(w, id).toMatch(/^ {4}name: [^\n]+\n {4}needs: gate\n/u);
      expect(w, id).toContain(when);
      expect(w, id).toContain("    timeout-minutes: 15\n");
      expect(w, id).toMatch(/\n {4}permissions:\n {6}contents: read\n {4}steps:\n/u);
      expect(w, id).not.toMatch(/cache: npm/u);
      expect(w, id).toContain("ref: ${{ needs.gate.outputs.commit || github.sha }}");
      let at = -1;
      for (const st of setup) {
        const i = w.indexOf(st);
        expect(i, `${id} runs ${st} after the step before`).toBeGreaterThan(at);
        at = i;
      }
    }
    // the suite in six disjoint file shards cut by measured time (packages/web/e2e/shard-plan.ts), every shard reported (no fail-fast)
    const e2e = job(r, "web-e2e");
    expect(e2e).toMatch(/^ {4}name: Web browser suite shard\n/u);
    expect(e2e).toContain("    strategy:\n      fail-fast: false\n      matrix:\n        shard: [1, 2, 3, 4, 5, 6]\n");
    expect(e2e).toContain("          SHARD: ${{ matrix.shard }}\n        run: npm run web:e2e -- --shard=\"$SHARD/6\"\n");
    for (const st of ["web:budget", "web:lighthouse", "web:latency", "web:visual"]) expect(e2e, `the shards run ${st}`).not.toContain(`npm run ${st}`);
    // the judgements, in order, none conditional; the visual gate is a job of its own (the 0.12.2 run met the cap with it here)
    const judge = job(r, "web-judge");
    expect(judge).not.toContain("npm run web:e2e");
    expect(judge).not.toContain("npm run web:visual");
    let at = -1;
    for (const st of ["npm run web:build", "npm run web:budget", "npm run web:lighthouse", "npm run web:latency"]) {
      const i = judge.indexOf(st);
      expect(i, `web-judge runs ${st} after the step before`).toBeGreaterThan(at);
      at = i;
    }
    expect(judge.split("\n        if:").length - 1, "no judgement is conditional").toBe(0);
    // the visual gate, then its bootstrap, none conditional but the failed-shot upload and the two bootstrap steps
    const visual = job(r, "web-visual");
    expect(visual).not.toContain("npm run web:e2e");
    for (const st of ["web:budget", "web:lighthouse", "web:latency"]) expect(visual, `the visual job runs no ${st}`).not.toContain(`npm run ${st}`);
    at = -1;
    for (const st of ["npm run web:build", "npm run web:visual\n", "npm run web:visual -- --update", "name: visual-baselines-linux"]) {
      const i = visual.indexOf(st);
      expect(i, `web-visual runs ${st} after the step before`).toBeGreaterThan(at);
      at = i;
    }
    expect(visual.split("\n        if:").length - 1, "only the failed-shot upload and the two bootstrap steps are conditional").toBe(3);
    // the shots that failed are uploaded as this run took them, on a visual failure only
    expect(visual).toContain('        run: VISUAL_ACTUAL_DIR="$RUNNER_TEMP/visual-actual" npm run web:visual\n');
    expect(visual).toContain("        if: failure() && steps.visual.outcome == 'failure'\n        uses: actions/upload-artifact@");
    expect(visual).toContain("          name: visual-actual-linux\n          path: ${{ runner.temp }}/visual-actual\n");
    // the fan-in keeps the name and fails on anything but three successes, a cancelled run aside
    const web = job(r, "web");
    expect(web).toMatch(/^ {4}name: Web \(the site shell, built and judged\)\n {4}needs: \[gate, web-e2e, web-judge, web-visual\]\n/u);
    expect(web).toContain(`    if: "!cancelled() && (needs.gate.outputs.publish == 'true' || needs.gate.outputs.browser == 'true')"\n`);
    expect(web).toContain("[[ $SHARDS == success ]] || {");
    expect(web).toContain("[[ $JUDGED == success ]] || {");
    expect(web).toContain("[[ $VISUAL == success ]] || {");
    expect(web).toContain("SHARDS: ${{ needs.web-e2e.result }}");
    expect(web).toContain("JUDGED: ${{ needs.web-judge.result }}");
    expect(web).toContain("VISUAL: ${{ needs.web-visual.result }}");
    // publish needs it, so a failure blocks the signed image; verify, tag and the page need publish
    expect(job(r, "publish")).toMatch(/^ {4}name: [^\n]+\n {4}needs: \[gate, web, snyk\]\n(?: {4}#[^\n]*\n)* {4}if: >-\n {6}\$\{\{ !cancelled\(\) && needs\.gate\.result == 'success' && needs\.gate\.outputs\.publish == 'true' && needs\.web\.result == 'success' &&\n/u);
    for (const j of ["verify", "tag", "release-page"]) expect(job(r, j), j).toMatch(/^ {4}name: [^\n]+\n {4}needs: \[gate, publish[\],]/u);
    // explicit conditions: with Snyk skipped by skip_snyk, a default success() would skip the whole chain after publish
    expect(job(r, "verify")).toContain("    if: ${{ !cancelled() && needs.publish.result == 'success' }}\n");
    expect(job(r, "tag")).toContain("    if: ${{ !cancelled() && needs.publish.result == 'success' && needs.verify.result == 'success' }}\n");
    expect(job(r, "release-page")).toContain("    if: ${{ !cancelled() && needs.publish.result == 'success' && needs.tag.result == 'success' }}\n");
    // a dispatch on a branch is the browser job alone: the gate checks nothing out and sets no publish
    const gate = job(r, "gate");
    expect(gate).toContain("      browser: ${{ steps.on.outputs.browser }}\n");
    expect(gate).toContain('if [[ $GITHUB_EVENT_NAME == workflow_dispatch && $GITHUB_REF == refs/heads/* ]]; then');
    expect(gate.split("        if: steps.on.outputs.browser == 'false'\n").length - 1, "the checkout and the tag check").toBe(2);
    expect(r).toContain("  group: ${{ github.ref_type == 'branch' && format('browser-{0}', github.ref) || 'release' }}\n");
    // the gate does not wait for a CI job that no longer exists
    expect(Object.values(REQUIRED_JOBS).flat()).not.toContain("Web (the site shell, built and judged)");
  });

  // viafrei-web#51 (the owner's decision 18 in #55): every test pipeline here stays at or under 30 minutes.
  it("cap every job of every workflow at 30 minutes; a job that calls a workflow is capped by that workflow's jobs", () => {
    let n = 0;
    for (const f of files) {
      const t = text(f);
      const body = /^jobs:\n([\s\S]*)$/mu.exec(t)?.[1] ?? "";
      const ids = [...body.matchAll(/^ {2}([A-Za-z0-9_-]+):\n/gmu)].map((m) => m[1] ?? "");
      expect(ids.length, `${f} has jobs`).toBeGreaterThan(0);
      for (const id of ids) {
        const j = job(t, id);
        if (/^ {4}uses: \.\/\.github\/workflows\/[\w-]+\.yml$/mu.test(j)) continue;
        const m = /^ {4}timeout-minutes: (\d+)$/mu.exec(j);
        expect(m, `${f} ${id} has timeout-minutes`).not.toBeNull();
        // the release's jobs at the owner's 15 minutes per job (release run 47804545479: a 25-minute shard)
        expect(Number(m?.[1]), `${f} ${id}`).toBeLessThanOrEqual(f.endsWith("release.yml") ? 15 : 30);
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

describe("the coverage report", () => {
  it("covers every source SonarCloud analyses: a source left out of the lcov reads as never run (#51)", () => {
    const sources = /^sonar\.sources=(.+)$/mu.exec(read("sonar-project.properties"))?.[1]?.split(",") ?? [];
    expect(sources.length).toBeGreaterThan(0);
    const coverage = read("vitest.config.ts").split("coverage: {")[1] ?? "";
    const include = [...(/^ *include: \[([^\]\n]*)\]/mu.exec(coverage)?.[1] ?? "").matchAll(/"([^"]+)"/gu)].map((m) => m[1]);
    for (const dir of sources) expect(include, `vitest.config.ts coverage.include names ${dir}/**`).toContain(`${dir.trim()}/**`);
  });
});

describe("dependabot", () => {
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
