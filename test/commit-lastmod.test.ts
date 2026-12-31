/** scripts/commit-lastmod.sh behind a gh stub: what it commits on the release branch, when it commits nothing, and when it refuses. */
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REPO } from "./helpers.js";

const BRANCH = "release-please--branches--main--components--viafrei-web";
const COMMIT = "c".repeat(40);
const MAP = '{\n  "version": 2,\n  "pages": {\n    "about:de": ["aa", "2026-12-31"]\n  }\n}\n';
const dir = mkdtempSync(join(tmpdir(), "vf-lastmod-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const bin = join(dir, "bin");
mkdirSync(bin);
// The branch's file, its blob, the commit (its body recorded) and the branch's head, old for the first LAG reads.
writeFileSync(
  join(bin, "gh"),
  `#!/usr/bin/env bash
set -euo pipefail
case "$*" in
  *"raw+json"*"/contents/packages/web/src/generated/lastmod.json?ref=${BRANCH}"*) command cat "$DIR/now" ;;
  *"-X PUT "*"/contents/packages/web/src/generated/lastmod.json --input "*) [[ $ANSWER == yes ]] || { echo "HTTP 409" >&2; exit 1; }; command cat "$6" > "$DIR/body"; echo ${COMMIT} ;;
  *"/contents/packages/web/src/generated/lastmod.json?ref=${BRANCH}"*) echo blob1 ;;
  *"/branches/${BRANCH}"*) n=$(command cat "$DIR/reads" 2>/dev/null || echo 0); echo $((n + 1)) > "$DIR/reads"; if (( n < LAG )); then echo old; else echo ${COMMIT}; fi ;;
  *) echo "unexpected gh $*" >&2; exit 9 ;;
esac
`,
);
chmodSync(join(bin, "gh"), 0o755);

type Body = { message: string; content: string; sha: string; branch: string };
function commit(now: string, made: string, o: { branch?: string; lag?: number; answer?: string } = {}): { code: number | null; out: string; body: Body | null } {
  for (const f of ["body", "reads"]) rmSync(join(dir, f), { force: true });
  writeFileSync(join(dir, "now"), now);
  writeFileSync(join(dir, "made.json"), made);
  const r = spawnSync("bash", [join(REPO, "scripts", "commit-lastmod.sh"), o.branch ?? BRANCH, join(dir, "made.json")], {
    encoding: "utf8",
    env: { PATH: `${bin}:${process.env["PATH"] ?? ""}`, DIR: dir, GH_REPO: "o/r", ANSWER: o.answer ?? "yes", LAG: String(o.lag ?? 0), READBACK_ATTEMPTS: "3", READBACK_PAUSE_S: "0" },
  });
  const body = join(dir, "body");
  return { code: r.status, out: r.stdout + r.stderr, body: existsSync(body) ? (JSON.parse(readFileSync(body, "utf8")) as Body) : null };
}

describe("commit-lastmod.sh", () => {
  it("commits the new dates on the release branch, over the file it read, and waits until the branch shows them", () => {
    const r = commit(MAP.replace("31", "30"), MAP, { lag: 2 });
    expect(r.out).toContain(COMMIT);
    expect(r.code).toBe(0);
    expect({ ...r.body, content: Buffer.from(r.body?.content ?? "", "base64").toString("utf8") }).toEqual({ message: "chore(release): lastmod", content: MAP, sha: "blob1", branch: BRANCH });
  });
  it("commits nothing when the branch holds them already", () => {
    expect(commit(MAP, MAP)).toMatchObject({ code: 0, body: null });
  });
  it("fails when the commit is refused, or the branch never shows it", () => {
    expect(commit("{}", MAP, { answer: "no" })).toMatchObject({ code: 1, body: null });
    expect(commit("{}", MAP, { lag: 9 }).code).toBe(1);
  });
  it("refuses another branch, and a file that is no map", () => {
    for (const branch of ["main", "", "release-please--x/../main"]) expect(commit("{}", MAP, { branch }), branch).toMatchObject({ code: 2, body: null });
    for (const made of ["", "[]", '{"version":1,"pages":{"a:de":[]}}', '{"version":2,"pages":{}}']) expect(commit("{}", made), made).toMatchObject({ code: 2, body: null });
  });
});
