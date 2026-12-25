/**
 * The backend gate (viafrei-web#51): each acceptance criterion is a planted case in a copy of exactly what
 * the gate reads. A planted backend fails, viafrei-api passes, viafrei-mcp passes only inside the
 * example asks, wherever the site shows them (decision 4), a consent script and a map asset pass, and "could not check" is exit 2, never 0.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  ALLOW_FILE, checkBackends, codeLines, cutTrailingComment, destructuredEnv, envBody, envKeys, envNames, hostMatches, importedName, main,
  MIN_CODE_FILES, netHelpersOnly, parseAllow, stripAllowComment,
} from "../scripts/check_backends.js";
import { REPO } from "./helpers.js";

const TMP = mkdtempSync(join(tmpdir(), "vf-backends-"));
afterAll(() => { rmSync(TMP, { recursive: true, force: true }); });

const READ = ["packages/web/src", "packages/design/src", "packages/web/astro.config.mjs", "docker-compose.yml", "Dockerfile", ALLOW_FILE];
let n = 0;
/** A fresh copy of what the gate reads, with `plant` applied to it. */
function copy(plant: (root: string) => void = () => undefined): string {
  const root = join(TMP, String(n++));
  for (const p of READ) cpSync(join(REPO, p), join(root, p), { recursive: true });
  plant(root);
  return root;
}
const put = (root: string, file: string, text: string): void => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const edit = (root: string, file: string, f: (s: string) => string): void => {
  const p = join(root, file);
  const before = readFileSync(p, "utf8");
  const after = f(before);
  expect(after, `the plant changed ${file}`).not.toBe(before);
  writeFileSync(p, after);
};
const PLANT = "packages/web/src/lib/planted.ts";
const judge = (plant: (root: string) => void): ReturnType<typeof checkBackends> => checkBackends(copy(plant));

describe("the real tree", () => {
  it("passes, and the CLI says how much it read and that no pending entry is left (exit 0; #55 removed the last)", () => {
    const r = spawnSync(process.execPath, [join(REPO, "scripts/check_backends.ts")], { encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^✓ backends — \d{3,} runtime file\(s\), .*; no pending entry left\n$/u);
  });
  it("a pending entry still in use is counted with the issue that removes it", () => {
    const v = judge((r) => {
      edit(r, ALLOW_FILE, (s) => `${s}pending  module:node:dns/promises until=#55\n`);
      put(r, PLANT, 'import { lookup } from "node:dns/promises";\nexport const go = lookup;\n');
    });
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toMatch(/; 1 pending entry still to remove \(#55\)$/u);
  });

  it("the CLI judges a copy through BACKENDS_ROOT and exits 1 on a planted backend", () => {
    const root = copy((r) => { put(r, PLANT, 'export const go = () => fetch("https://weather.example.org/v1");\n'); });
    const r = spawnSync(process.execPath, [join(REPO, "scripts/check_backends.ts")], { encoding: "utf8", env: { ...process.env, BACKENDS_ROOT: root } });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`✗ ${PLANT}:1: the host weather.example.org is not in ${ALLOW_FILE}`);
  });
});

describe("the CLI in process", () => {
  it("prints a pass to stdout and returns 0, a problem to stderr and returns 1", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect(main(REPO)).toBe(0);
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/^✓ backends — /u));
      expect(err).not.toHaveBeenCalled();
      const root = copy((r) => { put(r, PLANT, 'export const go = () => fetch("https://weather.example.org/v1");\n'); });
      expect(main(root)).toBe(1);
      expect(err).toHaveBeenCalledWith(expect.stringContaining(`✗ ${PLANT}:1: the host weather.example.org`));
      expect(err).toHaveBeenLastCalledWith("✗ backends: 1 problem(s)");
    } finally {
      log.mockRestore();
      err.mockRestore();
    }
  });
});

describe("AC1: a call to any other host or service, in code or configuration, fails", () => {
  it.each<[string, (root: string) => void, string]>([
    ["a fetch of a public host", (r) => { put(r, PLANT, 'export const go = () => fetch("https://weather.example.org/v1");\n'); }, "the host weather.example.org"],
    ["a WebSocket to a public host", (r) => { put(r, PLANT, 'export const go = () => new WebSocket("wss://stream.example.org/live");\n'); }, "the host stream.example.org"],
    ["a service name, even in a file that makes no call", (r) => { put(r, PLANT, 'export const WEATHER = "http://weather:9000";\n'); }, "the host weather:9000"],
    ["a cluster-internal name", (r) => { put(r, PLANT, 'export const W = "http://weather.viafrei.svc:9000";\n'); }, "the host weather.viafrei.svc:9000"],
    ["an IP address", (r) => { put(r, PLANT, 'export const W = "http://10.0.0.7:9000";\n'); }, "the host 10.0.0.7:9000"],
    ["an environment variable read by index", (r) => { put(r, PLANT, 'export const w = (env: Record<string, string>) => env["WEATHER_URL"];\n'); }, "the environment variable WEATHER_URL"],
    ["an environment variable read from process.env", (r) => { put(r, PLANT, "export const w = process.env.WEATHER_ORIGIN;\n"); }, "the environment variable WEATHER_ORIGIN"],
    ["an environment variable destructured", (r) => { put(r, PLANT, "export const { WEATHER_HOST } = process.env;\n"); }, "the environment variable WEATHER_HOST"],
    ["an environment variable named as a constant", (r) => { put(r, PLANT, 'export const WEATHER_ENV = "WEATHER_API_KEY";\n'); }, "the environment variable WEATHER_API_KEY"],
    ["node:http", (r) => { put(r, PLANT, 'import { request } from "node:http";\nexport const go = request;\n'); }, "the network module node:http"],
    ["undici", (r) => { put(r, PLANT, 'import { request } from "undici";\nexport const go = request;\n'); }, "the network module undici"],
    ["a database client", (r) => { put(r, PLANT, 'import pg from "pg";\nexport const go = pg;\n'); }, "the network module pg"],
    ["node:net's connect (its address helpers alone are allowed)", (r) => { put(r, PLANT, 'import { connect, isIP } from "node:net";\nexport const go = [connect, isIP];\n'); }, "the network module node:net"],
    ["node:dns outside its pending scope", (r) => { put(r, PLANT, 'import { lookup } from "node:dns";\nexport const go = lookup;\n'); }, "the network module node:dns"],
    ["a computed import", (r) => { put(r, PLANT, "export const go = (m: string) => import(m);\n"); }, "an import or require of a computed name"],
    ["the web service given another backend's address", (r) => { edit(r, "docker-compose.yml", (s) => s.replace("      VIAFREI_API_URL: http://api:8080\n", "      VIAFREI_API_URL: http://api:8080\n      WEATHER_URL: http://weather:9000\n")); }, "the environment variable WEATHER_URL"],
    ["the web service depending on another service", (r) => { edit(r, "docker-compose.yml", (s) => s.replace("      api: { condition: service_healthy }\n    ports:\n", "      api: { condition: service_healthy }\n      weather: { condition: service_healthy }\n    ports:\n")); }, "the host weather"],
    ["an ENV of the Dockerfile", (r) => { edit(r, "Dockerfile", (s) => s.replace("USER 10001:10001\n", "ENV WEATHER_URL=http://weather:9000\nUSER 10001:10001\n")); }, "the environment variable WEATHER_URL"],
  ])("%s", (_name, plant, says) => {
    const v = judge(plant);
    expect(v.code).toBe(1);
    expect(v.lines.join("\n")).toContain(says);
  });

  it("a URL in a comment is prose, not a call", () => {
    expect(judge((r) => { put(r, PLANT, '// fetch("http://weather:9000")\n/**\n * http://weather:9000\n */\nexport const x = 1; // http://weather:9000\n'); }).code).toBe(0);
  });

  it("an allowed module is judged by its scope alone: in scope it passes, outside it fails once, never also as unlisted", () => {
    const scoped = (r: string): void => { edit(r, ALLOW_FILE, (s) => `${s}pending  module:node:dns/promises until=#55 scope=packages/web/src/lib/planted.ts\n`); };
    // in scope it passes (before #55 this was 1: the shell's own crawler-verify.ts imported it, outside the planted scope)
    expect(judge((r) => { scoped(r); put(r, PLANT, 'import { lookup } from "node:dns/promises";\nexport const go = lookup;\n'); }).code).toBe(0);
    const v = judge((r) => { scoped(r); put(r, "packages/web/src/lib/other.ts", 'import { lookup } from "node:dns/promises";\nexport const go = lookup;\n'); });
    const here = v.lines.filter((l) => l.includes("packages/web/src/lib/other.ts:1:"));
    expect(here).toEqual(["  ✗ packages/web/src/lib/other.ts:1: node:dns/promises is imported outside its scope in scripts/backends.allow"]);
  });

  it("node:net's address helpers alone pass, a type import and a rename included", () => {
    expect(judge((r) => { put(r, PLANT, 'import { isIP, type BlockList as B } from "node:net";\nexport const go = [isIP];\n'); }).code).toBe(0);
  });

  it("a property read with optional chaining, an environment read by index and a destructured default all count", () => {
    const v = judge((r) => { put(r, PLANT, 'export const a = process.env?.RAIN_URL;\nexport const b = import.meta.env["SNOW_URL"];\nexport const { HAIL_URL = "x", FOG_URL: fog } = import.meta.env;\n'); });
    expect(v.code).toBe(1);
    for (const n of ["RAIN_URL", "SNOW_URL", "HAIL_URL", "FOG_URL"]) expect(v.lines.join("\n")).toContain(`the environment variable ${n}`);
  });

  it("an ENV of the Dockerfile in the legacy `ENV KEY value` form is judged by its key", () => {
    const v = judge((r) => { edit(r, "Dockerfile", (s) => s.replace("USER 10001:10001\n", "ENV WEATHER_URL http://weather:9000\nUSER 10001:10001\n")); });
    expect(v.code).toBe(1);
    expect(v.lines.join("\n")).toContain("the environment variable WEATHER_URL");
    expect(v.lines.join("\n")).toContain("the host weather:9000");
  });

  it("a CRLF Dockerfile is judged as docker reads it: the ENV keys of its lines are not hidden by the \\r", () => {
    const v = judge((r) => { edit(r, "Dockerfile", (s) => s.replace("USER 10001:10001\n", "ENV WEATHER_HOST=weather\nUSER 10001:10001\n").replaceAll("\n", "\r\n")); });
    expect(v.code).toBe(1);
    expect(v.lines.join("\n")).toContain("the environment variable WEATHER_HOST");
  });

  it("a public link in a file that makes no call is a link the page prints", () => {
    expect(judge((r) => { put(r, PLANT, 'export const SOURCE = "https://www.example.org/licence";\n'); }).code).toBe(0);
  });
});

describe("AC2: viafrei-api passes; viafrei-mcp passes only for the example asks, wherever the site shows them (decision 4)", () => {
  // Since the main app's 2.6.60 the site has no viafrei-mcp address of its own (the example asks are the digest's
  // routes), so the real list holds no `mcp` line. The decision-4 rule is judged on a copy that grants one: the
  // examples page hands the address on, inside its scope.
  const EXAMPLES = "packages/web/src/layouts/ExamplesPage.astro";
  const grantMcp = (root: string): void => {
    appendFileSync(join(root, ALLOW_FILE), `mcp      env:MCP_INTERNAL_URL  scope=${EXAMPLES}\nmcp      field:mcpInternalUrl  scope=${EXAMPLES}\nmcp      host:mcp              scope=${EXAMPLES}\n`);
    edit(root, EXAMPLES, (x) => x.replace("const asks =", 'const again = (env as { mcpInternalUrl?: string }).mcpInternalUrl ?? process.env["MCP_INTERNAL_URL"] ?? "http://mcp:8788";\nconst asks ='));
  };
  it.each<[string, string]>([
    ["the API's address from the environment", 'export const go = (env: Record<string, string>) => fetch(`${env["VIAFREI_API_URL"]}/v1/fuel`);\n'],
    ["the API's service name", 'export const go = () => fetch("http://api:8080/v1/fuel");\n'],
    ["the API key's variable", 'export const k = (env: Record<string, string>) => env["VIAFREI_API_KEY"];\n'],
  ])("%s passes", (_n, code) => {
    expect(judge((r) => { put(r, PLANT, code); }).code).toBe(0);
  });

  it("the MCP address handed on by an examples page passes", () => {
    const v = judge((r) => { grantMcp(r); });
    expect(v.lines).toEqual([expect.stringMatching(/^✓ backends/u)]);
  });

  it("without a granted line, the MCP address on the examples page fails as an unlisted backend", () => {
    const v = judge((r) => { edit(r, EXAMPLES, (x) => x.replace("const asks =", 'const again = "http://mcp:8788";\nconst asks =')); });
    expect(v.code).toBe(1);
    expect(v.lines.join("\n")).toContain(`${EXAMPLES}:`);
  });

  it.each<[string, string, string]>([
    ["the MCP address used by another page", "export const go = (e: { mcpInternalUrl?: string }) => e.mcpInternalUrl;\n", "mcpInternalUrl carries viafrei-mcp's address and is used outside the example asks, wherever the site shows them; decision 4"],
    ["the MCP service named by another file", 'export const go = () => fetch("http://mcp:8788/internal/examples");\n', "mcp:8788 is viafrei-mcp, named outside the example asks, wherever the site shows them; decision 4"],
    ["the MCP variable read by another file", 'export const go = (env: Record<string, string>) => env["MCP_INTERNAL_URL"];\n', "MCP_INTERNAL_URL is viafrei-mcp's address, read outside the example asks, wherever the site shows them; decision 4"],
  ])("%s fails", (_n, code, says) => {
    const v = judge((r) => { grantMcp(r); put(r, "packages/web/src/lib/news-planted.ts", code); });
    expect(v.code).toBe(1);
    expect(v.lines.join("\n")).toContain(`packages/web/src/lib/news-planted.ts:1: ${says}`);
  });
});

describe("AC3: a browser script behind consent and a map asset pass; the allow list is one reviewed file", () => {
  it("the consent island's Google tag, loaded by a file that also makes a call, passes", () => {
    const code = 'export const tag = (id: string) => { const s = document.createElement("script"); s.src = "https://www.googletagmanager.com/gtag/js?id=" + id; return fetch("/fragment/consent").then(() => s); };\n';
    expect(judge((r) => { put(r, PLANT, code); }).code).toBe(0);
  });

  it("a map asset passes once its host is a `browser` line of the allow list, and fails before", () => {
    const code = 'export const style = () => fetch("https://tiles.example-maps.org/style.json");\n';
    expect(judge((r) => { put(r, PLANT, code); }).code).toBe(1);
    const v = judge((r) => { put(r, PLANT, code); appendFileSync(join(r, ALLOW_FILE), "browser  host:tiles.example-maps.org\n"); });
    expect(v.code).toBe(0);
  });

  it("the gate reads one allow list, and every pending entry names the issue that removes it", () => {
    const entries = parseAllow(readFileSync(join(REPO, ALLOW_FILE), "utf8"));
    for (const e of entries.filter((x) => x.cls === "pending")) expect(e.until, `${e.kind}:${e.value}`).toMatch(/^#\d+$/u);
    for (const e of entries.filter((x) => x.cls === "mcp")) expect(e.scope?.length, `${e.kind}:${e.value}`).toBeGreaterThan(0);
    expect(entries.filter((x) => x.cls === "api").map((e) => `${e.kind}:${e.value}`)).toEqual(["env:VIAFREI_API_URL", "env:VIAFREI_API_KEY", "host:api", "host:127.0.0.1:8080"]); // the last: a local stack's API, the origin without VIAFREI_API_URL
  });
});

describe("the allow list stays honest", () => {
  it("an entry nothing uses is stale and fails, so a pending backend leaves the list with its last use", () => {
    const v = judge((r) => { appendFileSync(join(r, ALLOW_FILE), "pending  host:weather  until=#13\n"); });
    expect(v.code).toBe(1);
    expect(v.lines.join("\n")).toMatch(/scripts\/backends\.allow:\d+: pending host:weather is stale/u);
  });

  it.each<[string, string, string]>([
    ["a pending entry with no issue", "pending  host:weather\n", "names the issue that removes it"],
    ["an until on a non-pending entry", "api  host:weather  until=#13\n", "only a pending entry has until="],
    ["an mcp entry with no scope", "mcp  host:mcp2\n", "scoped to the example asks, wherever the site shows them; decision 4"],
    ["an unknown class", "maybe  host:weather\n", "unknown class 'maybe'"],
    ["an unknown kind", "api  url:weather\n", "is not <kind>:<value>"],
    ["an unknown option", "api  host:weather  why=because\n", "is neither scope="],
    ["an entry listed twice", "api  host:api\n", "host:api is listed twice"],
  ])("%s cannot be judged (exit 2)", (_n, line, says) => {
    const v = judge((r) => { appendFileSync(join(r, ALLOW_FILE), line); });
    expect(v.code).toBe(2);
    expect(v.lines[0]).toContain(says);
  });
});

describe("could not check is exit 2, never a pass", () => {
  it.each<[string, (root: string) => void, string]>([
    ["no allow list", (r) => { rmSync(join(r, ALLOW_FILE)); }, `no ${ALLOW_FILE}`],
    ["an empty allow list", (r) => { writeFileSync(join(r, ALLOW_FILE), "# nothing\n"); }, "lists nothing"],
    ["too few runtime files", (r) => { rmSync(join(r, "packages/web/src"), { recursive: true }); rmSync(join(r, "packages/design/src"), { recursive: true }); }, `found only 1 runtime file(s)`],
    ["no web service", (r) => { edit(r, "docker-compose.yml", (s) => s.replace("\n  web:\n", "\n  site:\n")); }, "has no 'web' service"],
    ["no Dockerfile", (r) => { rmSync(join(r, "Dockerfile")); }, "no Dockerfile"],
  ])("%s", (_n, plant, says) => {
    const v = judge(plant);
    expect(v.code).toBe(2);
    expect(v.lines[0]).toContain(says);
  });

  it("an allow list that cannot be read is an error, not a verdict", () => {
    const root = copy((r) => { rmSync(join(r, ALLOW_FILE)); mkdirSync(join(r, ALLOW_FILE)); });
    expect(() => checkBackends(root)).toThrow(/EISDIR/u);
  });

  it("node_modules and dist under a code directory are not runtime code", () => {
    const code = 'export const go = () => fetch("http://weather:9000");\n';
    expect(judge((r) => { put(r, "packages/web/src/node_modules/x/index.ts", code); put(r, "packages/web/src/dist/x.js", code); }).code).toBe(0);
  });

  it("the floor of runtime files is well under the real count", () => {
    expect(MIN_CODE_FILES).toBeLessThan(100);
  });
});

describe("the helpers", () => {
  it("hostMatches: exact, any port of a bare name, a wildcard's subdomains, nothing else", () => {
    expect(hostMatches("api", "api:8080")).toBe(true);
    expect(hostMatches("api", "api")).toBe(true);
    expect(hostMatches("api", "api.example.org")).toBe(false);
    expect(hostMatches("127.0.0.1:8792", "127.0.0.1:8791")).toBe(false);
    expect(hostMatches("*.clarity.ms", "www.clarity.ms")).toBe(true);
    expect(hostMatches("*.clarity.ms", "evilclarity.ms")).toBe(false);
  });

  it("stripAllowComment: a comment runs from the first `#` that is no issue number, never across a line terminator", () => {
    expect(stripAllowComment("api  host:api  # the API")).toBe("api  host:api  ");
    expect(stripAllowComment("pending  host:x  until=#13  # why")).toBe("pending  host:x  until=#13  ");
    expect(stripAllowComment("pending  host:x  until=#13")).toBe("pending  host:x  until=#13");
    expect(stripAllowComment("api host:api #")).toBe("api host:api ");
    expect(stripAllowComment("a # b\r")).toBe("a # b\r");
    expect(stripAllowComment("a # b\r# c")).toBe("a # b\r");
  });

  it("cutTrailingComment: a `//` after white space and before white space or the end; a URL's `//` stays", () => {
    expect(cutTrailingComment('go("http://x") // why')).toBe('go("http://x")');
    expect(cutTrailingComment("a = 1 //")).toBe("a = 1");
    expect(cutTrailingComment("a = 1 //x // y")).toBe("a = 1 //x");
    expect(cutTrailingComment("//x")).toBe("//x");
    expect(cutTrailingComment("a // b\r c")).toBe("a // b\r c");
    expect(cutTrailingComment("a = b")).toBe("a = b");
  });

  it("envNames: property, optional, index, constant and destructured names, in the order the line holds them", () => {
    expect([...envNames('f(env["B_URL"], env.A, process.env?.C, "D_TOKEN")')]).toEqual(["B_URL", "A", "C", "D_TOKEN"]);
    expect([...envNames("const { A, B: b, C = 1, } = process.env")]).toEqual(["A", "B", "C"]);
    // the site's own door (packages/web/src/lib/process-env.ts)
    expect([...envNames('f(processEnv()["A_URL"], processEnv().B); const { C } = processEnv();')]).toEqual(["A_URL", "B", "C"]);
    expect([...envNames("const x = 1")]).toEqual([]);
  });

  it("destructuredEnv: the `{` after the previous `}`, and nothing without one", () => {
    expect(destructuredEnv("{a} {B} = process.env")).toEqual(["B"]);
    expect(destructuredEnv("} = process.env")).toEqual([]);
    expect(destructuredEnv("{A} = process.envX")).toEqual([]);
    expect(destructuredEnv("x {A}} = import.meta.env")).toEqual([]);
  });

  it("importedName and netHelpersOnly", () => {
    expect(importedName(" type BlockList  as  B ")).toBe("BlockList");
    expect(importedName("isIP")).toBe("isIP");
    expect(netHelpersOnly('import { isIP, isIPv6 as v6 } from "net";')).toBe(true);
    expect(netHelpersOnly('import { connect } from "node:net";')).toBe(false);
    expect(netHelpersOnly('import { } from "node:net";')).toBe(false);
    expect(netHelpersOnly('import net from "node:net";')).toBe(false);
  });

  it("envBody and envKeys read one Dockerfile ENV line (the Dockerfile is split on CRLF or LF first)", () => {
    expect(envBody("ENV A=1 B=2")).toBe("A=1 B=2");
    expect(envBody("ENV   ")).toBe(" ");
    expect(envBody("ENVA=1")).toBeUndefined();
    expect(envBody("ENV")).toBeUndefined();
    expect(envBody("RUN x")).toBeUndefined();
    expect(envBody("ENV A=1\r")).toBeUndefined();
    expect(envKeys("A=1 B_2=\"x y\" 9C=3")).toEqual(["A", "B_2", "C"]);
    expect(envKeys("KEY some value")).toEqual(["KEY"]);
    expect(envKeys("9=1")).toEqual(["9=1"]);
  });

  it("codeLines blanks comment lines and keeps line numbers", () => {
    expect(codeLines('a\n// b\n/* c\n d */\n * e\n<!-- f -->\ng("http://x") // h')).toEqual(["a", "", "", "", "", "", 'g("http://x")']);
  });
});
