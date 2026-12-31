/** scripts/zap-scan.sh behind a docker stub: 1 is a finding, 2 a scan that could not be made, and the rules reach ZAP. */
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REPO } from "./helpers.js";

const dir = realpathSync(mkdtempSync(join(tmpdir(), "vf-zap-")));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(dir, "scripts"));
mkdirSync(join(dir, "bin"));
for (const f of ["zap-scan.sh", "zap-sarif.mjs", "zap-verdict.ts", "zap-rules.tsv"]) copyFileSync(join(REPO, "scripts", f), join(dir, "scripts", f));
// BREAK names the call that fails; REPORT is what ZAP wrote. As docker does, stdin goes in with --interactive only.
writeFileSync(
  join(dir, "bin", "docker"),
  `#!/usr/bin/env bash
case "$*" in
  "network create "*) [[ $BREAK != network ]] ;;
  "run -d "*) [[ $BREAK != app ]] ;;
  "exec "*) [[ $BREAK != healthz ]] ;;
  "run "*) if [[ " $* " == *" --interactive "* ]]; then cat > "$DIR/rules"; fi; [[ $BREAK != zap ]] || exit 3 ;;
  "cp "*zap.json*) [[ $BREAK != sarif ]] || echo 'process.exit(1)' > "$DIR/scripts/zap-sarif.mjs"; printf '%s' "$REPORT" > "\${!#}/zap.json" ;;
esac
`,
);
chmodSync(join(dir, "bin", "docker"), 0o755);
const alert = JSON.stringify({ site: [{ alerts: [{ pluginid: "99999", name: "planted", riskcode: "1", instances: [] }] }] });

function scan(o: { broken?: string; report?: string } = {}): { code: number | null; out: string } {
  rmSync(join(dir, "zap-report"), { recursive: true, force: true });
  const env = { ...process.env, PATH: `${join(dir, "bin")}:${process.env["PATH"] ?? ""}`, DIR: dir, IMAGE: "i", ZAP_READY_S: "1", BREAK: o.broken ?? "", REPORT: o.report ?? '{"site":[]}' };
  const r = spawnSync("bash", [join(dir, "scripts", "zap-scan.sh")], { encoding: "utf8", env });
  return { code: r.status, out: r.stdout + r.stderr };
}

describe("zap-scan.sh", () => {
  it("passes a report without an alert, and gives ZAP the rules", () => {
    const r = scan();
    expect(r.code, r.out).toBe(0);
    expect(readFileSync(join(dir, "rules"), "utf8")).toBe(readFileSync(join(REPO, "scripts", "zap-rules.tsv"), "utf8"));
  });
  it("is 1 for a finding: an alert without a rule, an image that never answers", () => {
    expect(scan({ report: alert }).code).toBe(1);
    expect(scan({ broken: "healthz" }).code).toBe(1);
  });
  it("is 1 for a finding in a readable report, though ZAP ended with an error or the report has no SARIF form", () => {
    for (const broken of ["zap", "sarif"]) {
      expect(scan({ broken, report: alert }).code, broken).toBe(1);
      expect(scan({ broken }).code, broken).toBe(2);
      copyFileSync(join(REPO, "scripts", "zap-sarif.mjs"), join(dir, "scripts", "zap-sarif.mjs"));
    }
  });
  it("is 2 for a scan that could not be made: no network, no container, no report, a cut-off one", () => {
    for (const o of [{ broken: "network" }, { broken: "app" }, { report: "" }, { report: alert.slice(0, -9) }]) expect(scan(o).code, JSON.stringify(o)).toBe(2);
  });
});
