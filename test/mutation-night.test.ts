/** The night's two questions (scripts/mutation-night.sh) and the workflow that asks them, against a gh that writes its calls down. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REPO } from "./helpers.js";

const dir = mkdtempSync(join(tmpdir(), "mutation-night-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const [gh, calls] = [join(dir, "gh"), join(dir, "calls")];
// each question's answer is an environment variable; one that is "fail" is a GitHub that does not answer
writeFileSync(
  gh,
  `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "${calls}"
say() { [[ $1 != fail ]] || exit 1; printf '%s\\n' "$1"; }
case "$*" in
  *"/runs?head_sha="*) say "$GREEN" ;;
  *"/jobs?per_page"*) say "$JOBS" ;;
  *"/issues?state=open"*) say "$OPEN" ;;
  *) say "$WRITE" ;;
esac
`,
  { mode: 0o755 },
);

const SHA = "a".repeat(40);
const run = (verb: string, env: Readonly<Record<string, string>> = {}): { status: number | null; out: string; calls: string } => {
  writeFileSync(calls, "");
  const r = spawnSync("bash", [join(REPO, "scripts/mutation-night.sh"), verb], {
    encoding: "utf8",
    env: { PATH: process.env["PATH"] ?? "", GH_BIN: gh, GH_REPO: "o/r", GITHUB_SHA: SHA, GITHUB_EVENT_NAME: "schedule", GITHUB_RUN_ID: "77", ASSIGNEE: "somebody", GREEN: "0", JOBS: "- Mutation shard (7): failure", OPEN: "", WRITE: "https://github.com/o/r/issues/1", ...env },
  });
  return { status: r.status, out: r.stdout, calls: readFileSync(calls, "utf8") };
};

describe("is a night needed", () => {
  it("not on a commit a night passed on; a pull request's run is none", () => {
    expect(run("needed").out).toBe("run=true\n");
    const judged = run("needed", { GREEN: "1" });
    expect(judged.out).toBe("run=false\n");
    expect(judged.calls).toContain(`mutation.yml/runs?head_sha=${SHA}&status=success`);
    expect(judged.calls).toContain('.event == "schedule" or .event == "workflow_dispatch"');
  });

  it("always by hand, and whenever GitHub does not say", () => {
    expect(run("needed", { GREEN: "1", GITHUB_EVENT_NAME: "workflow_dispatch" })).toMatchObject({ out: "run=true\n", calls: "" });
    for (const GREEN of ["fail", "null"]) expect(run("needed", { GREEN }), GREEN).toMatchObject({ status: 0, out: "run=true\n" });
  });
});

describe("a red night", () => {
  it("opens one issue, which names the run and its jobs", () => {
    const r = run("report");
    expect(r.status).toBe(0);
    for (const s of ["repos/o/r/issues -f title=The nightly mutation run is red", "assignees[]=somebody", "actions/runs/77", "Mutation shard (7): failure", "creator=github-actions%5Bbot%5D"]) expect(r.calls).toContain(s);
    expect(run("report", { JOBS: "fail" })).toMatchObject({ status: 0 });
  });

  it("comments the open one instead", () => {
    const r = run("report", { OPEN: "41\n52" });
    expect(r.status).toBe(0);
    expect(r.calls).toContain("repos/o/r/issues/41/comments -f body=");
    expect(r.calls).not.toContain("title=The");
  });

  it("is red itself when GitHub does not take it, and opens no second issue unseen", () => {
    expect(run("report", { WRITE: "fail" }).status).toBe(1);
    const blind = run("report", { OPEN: "fail" });
    expect(blind.status).toBe(1);
    expect(blind.calls).not.toContain("title=The");
  });

  it("another word is a wrong call", () => expect(run("clear")).toMatchObject({ status: 2, calls: "" }));
});

describe("mutation.yml", () => {
  const wf = readFileSync(join(REPO, ".github/workflows/mutation.yml"), "utf8");
  /** The shell text of the step with this name, for the values given in its environment. */
  const step = (name: string): string => {
    const at = wf.slice(wf.indexOf(`- name: ${name}\n`));
    const [, body = ""] = /\n {8}run: \|\n((?: {10}.*\n)+)/u.exec(at) ?? [];
    expect(body, name).not.toBe("");
    return body.replaceAll(/^ {10}/gmu, "");
  };
  const status = (script: string, env: Readonly<Record<string, string>>): number | null => spawnSync("bash", ["-eo", "pipefail", "-c", script], { env: { PATH: process.env["PATH"] ?? "", ...env } }).status;

  it("is green only when every planned part ran green, or none was planned", () => {
    const gate = step("Every part finished green");
    for (const [PLAN, COUNT, SHARDS, want] of [["success", "8", "success", 0], ["success", "0", "skipped", 0], ["success", "8", "skipped", 1], ["success", "8", "failure", 1], ["success", "3", "cancelled", 1], ["failure", "", "skipped", 1]] as const) expect(status(gate, { PLAN, COUNT, SHARDS }), `${PLAN} ${COUNT} ${SHARDS}`).toBe(want);
  });

  it("writes issues from the report of a night on main alone, and uses no secret but the run's own", () => {
    expect(wf.split("issues: write").length - 1).toBe(1);
    expect(wf).toContain("if: always() && github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && needs.mutation.result != 'success'\n");
    expect([...wf.matchAll(/secrets\.(\w+)/gu)].map((m) => m[1])).toEqual(["GITHUB_TOKEN", "GITHUB_TOKEN"]);
  });
});
