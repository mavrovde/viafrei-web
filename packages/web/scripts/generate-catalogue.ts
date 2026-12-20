/**
 * `src/generated/catalogue.json` — what the MCP server actually serves, read
 * at BUILD time from the server itself (#379 work item 2, #143): the tool
 * names and titles, the prompts, the resources, and the release this build
 * belongs to (version from the root package.json, its date and CHANGELOG
 * anchor from that version's own block), and the MCP Server Card the server
 * serves on mcp.viafrei.de (#534) — the document viafrei.de serves on
 * `/.well-known/mcp/server-card.json`, so the two hosts cannot describe the
 * server two ways. Never typed: `test/pages-content.test.ts`
 * fails when this copy and the booted server disagree.
 *
 * the main app's 2.6.60: the old MCP server left this repository, so nothing here can
 * boot it any more. The server's half — tools, prompts, resources, the
 * not-covered lines, the Server Card, each tool's schema and the JSON-RPC
 * codes — is now the committed copy as 2.6.59's server listed it, carried
 * forward unchanged (the card's version is this release, as before); viafrei-mcp's own catalogue is its
 * successor (mcp #244).
 * This repository's half is recomputed on every run: the release block, the
 * contract releases from CHANGELOG.md, and every credit line and licence class
 * from the register (`@viafrei/ingest`'s `ATTRIBUTION`, moved here from the old
 * server). An empty listing is a refusal (exit 2) and never an empty page section.
 *
 *   npx tsx packages/web/scripts/generate-catalogue.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { licenceClassOf, type LicenceClass } from "../src/site/licence-classes.js";
import { releaseDateOf } from "./release-date.js";
import listing from "../src/recorded/viafrei-mcp-listing.json" with { type: "json" };
import { appReference, type AppAny } from "../test/app-reference.js";
const { ATTRIBUTION, conditionAsRegistered, creditParts, holdsNoData, licenceTextOf } = await appReference(import.meta.url, "@viafrei/ingest");

/** The SEP-2127 MCP Server Card (#534), as the old server built it; carried forward unchanged since 2.6.60. */
export type ServerCard = {
  readonly $schema: string;
  readonly name: string;
  readonly version: string;
  readonly title: string;
  readonly description: string;
  readonly websiteUrl: string;
  readonly repository: { readonly url: string; readonly source: string };
  readonly remotes: readonly { readonly type: "streamable-http"; readonly url: string; readonly supportedProtocolVersions: readonly string[] }[];
  readonly _meta: Readonly<Record<string, unknown>>;
};

export type Catalogue = {
  readonly release: { readonly version: string; readonly date: string; readonly anchor: string };
  /** `description`: the first sentence of the tool's own description — the one line `/llms-full.txt` prints (#531). */
  readonly tools: readonly { readonly name: string; readonly title: string; readonly description: string }[];
  readonly prompts: readonly { readonly name: string; readonly description: string }[];
  readonly resources: readonly { readonly uri: string; readonly name: string }[];
  /** `viafrei://coverage` → `notCovered`: what the server says it does NOT answer (static part only; the feed table needs the database). */
  readonly notCovered: readonly string[];
  /** Every source the server answers from today (#142 item 5): the register's credit line, verbatim, German. `planned` and `discontinued` rows are left out — no data, no credit. */
  /** The SEP-2127 card (#534), as 2.6.59's server built it, carried forward unchanged (the main app's 2.6.60). */
  readonly serverCard: ServerCard;
  readonly credits: readonly { readonly id: string; readonly text: string; readonly url: string; readonly licence: { readonly name: string; readonly url: string } | null; readonly condition: string | null; readonly altered: string | null; readonly verbatim: boolean; readonly parts: readonly { readonly text: string; readonly href: string | null }[] | null }[];
};

/**
 * `src/generated/contract.json` (#992): what the business and developers pages need beyond the catalogue, in a file
 * of its own so that a schema edit moves the `lastmod` of those two pages only, never of every page that lists the
 * tool names. Written by the same run, from the same booted server; `test/contract-992.test.ts` is its drift test.
 *
 *   - `tools`: each tool's arguments (name, JSON type, required, the enum when the schema closes the value; `language`
 *     left out because every tool takes it) and its whole input schema, verbatim, for the page's `<details>`;
 *   - `contractReleases`: the newest releases whose CHANGELOG block names a tool, at most `CONTRACT_RELEASES` — the
 *     version, its date and the tools it names, never the block's English prose;
 *   - `errors`: the JSON-RPC codes a client meets, from the server's own constants;
 *   - `licenceClasses`: each credited source's licence class (`src/site/licence-classes.ts`);
 *   - `licenceClassesBySourceUrl`: the same classes by the page the register names for the source (its `url`), where
 *     every register row naming that page is in one class. viafrei-api credits a source family by its own id, not the
 *     register's, and states that page as the line's `sourceUrl` ("the page the source register names for the
 *     family"): the business page's gate (#1190) classes an API credit by it. A page whose rows differ in class, or a
 *     family the API states no such page for, is classed nowhere, so the gate refuses it.
 */
export type Contract = {
  readonly tools: readonly { readonly name: string; readonly args: readonly ToolArg[]; readonly schema: Readonly<Record<string, unknown>> }[];
  readonly contractReleases: readonly { readonly version: string; readonly date: string; readonly tools: readonly string[] }[];
  readonly errors: { readonly rateLimited: number; readonly sessionNotFound: number };
  readonly licenceClasses: Readonly<Record<string, LicenceClass>>;
  readonly licenceClassesBySourceUrl: Readonly<Record<string, LicenceClass>>;
};

export type ToolArg = { readonly name: string; readonly type: string; readonly required: boolean; readonly enum?: readonly string[] };

/** How many releases "What's new" lists (#992: "the last three releases that touched the tool contract"). */
export const CONTRACT_RELEASES = 3;

/** A tool's arguments as its input schema declares them, `language` left out. */
export function argsOf(schema: { readonly properties?: unknown; readonly required?: unknown }): ToolArg[] {
  const props = (typeof schema.properties === "object" && schema.properties !== null ? schema.properties : {}) as Record<string, Record<string, unknown>>;
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  return Object.entries(props)
    .filter(([name]) => name !== "language")
    .map(([name, p]) => {
      const items = (typeof p["items"] === "object" && p["items"] !== null ? p["items"] : {}) as Record<string, unknown>;
      const type = typeof p["type"] === "string" ? (p["type"] === "array" && typeof items["type"] === "string" ? `${items["type"]}[]` : p["type"]) : Array.isArray(p["anyOf"]) ? "union" : "any";
      const en = Array.isArray(p["enum"]) ? p["enum"] : Array.isArray(items["enum"]) ? items["enum"] : null;
      const arg: ToolArg = { name, type, required: required.has(name) };
      return en !== null && en.length <= 12 && en.every((v) => typeof v === "string") ? { ...arg, enum: en } : arg;
    });
}

/**
 * The newest CHANGELOG blocks that name a catalogue tool in backticks, at most `max` (#992). A block is
 * `## [X.Y.Z] — YYYY-MM-DD` up to the next `## [`; `[Unreleased]` is never a release.
 */
export function contractReleasesOf(changelog: string, toolNames: readonly string[], max: number = CONTRACT_RELEASES): { version: string; date: string; tools: string[] }[] {
  const out: { version: string; date: string; tools: string[] }[] = [];
  const heads = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\] — (\d{4}-\d{2}-\d{2})$/gm)];
  for (let i = 0; i < heads.length && out.length < max; i += 1) {
    const h = heads[i]!;
    const end = changelog.indexOf("\n## [", h.index + 1);
    const body = changelog.slice(h.index, end === -1 ? undefined : end);
    const tools = toolNames.filter((n) => body.includes(`\`${n}\``));
    if (tools.length > 0) out.push({ version: h[1]!, date: h[2]!, tools });
  }
  return out;
}

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");

/**
 * One line about a tool for `/llms-full.txt` (#531): its description's first
 * sentence — a full stop counts only before a capital and outside brackets, so
 * "(nextbike incl. KVB)" does not end it — cut at a word and marked "…" when
 * it runs past 240 characters.
 */
export function oneLine(s: string | undefined): string {
  const t = (s ?? "").trim().replace(/\s+/g, " ");
  const open = (x: string): boolean => (x.match(/\(/g) ?? []).length > (x.match(/\)/g) ?? []).length;
  let first = t;
  for (const m of t.matchAll(/[.!?](?=\s+[A-ZÄÖÜ(]|$)/g)) {
    const head = t.slice(0, m.index + 1);
    if (!open(head)) {
      first = head;
      break;
    }
  }
  if (first.length <= 240) return first;
  return `${first.slice(0, 240).replace(/\s+\S*$/, "")}…`;
}

/** The committed copy of a generated file: since the main app's 2.6.60 the server's half is read from it, never re-listed. */
function committed<T>(file: "catalogue.json" | "contract.json"): T {
  return JSON.parse(readFileSync(join(here, "..", "src", "generated", file), "utf8")) as T;
}

export function buildCatalogue(): Catalogue {
  const was = committed<Catalogue>("catalogue.json");
  const version = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version;
  const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  return {
    release: { version, date: releaseDateOf(changelog, version, new Date(), was.release), anchor: version.replace(/\./g, "") },
    tools: was.tools,
    prompts: was.prompts,
    resources: was.resources,
    notCovered: was.notCovered,
    // 2.6.60 review: the card describes viafrei-mcp, which this repository no longer builds, so it says that server's
    // version, from its recorded listing (src/recorded/viafrei-mcp-listing.json), never this repository's release
    serverCard: { ...was.serverCard, version: listing.serverInfo.version },
    credits: Object.entries(ATTRIBUTION as Record<string, AppAny>)
      .filter(([, row]) => !holdsNoData(row))
      // `licence`: the licence text the row's licence obliges a link to (CC BY 4.0 § 3(a)(1)(C), owner 2026-10-05), from the one map in @viafrei/ingest.
      // `condition`: a publisher's condition of use beyond the licence (#454, the RVWD line of the
      // Landesmeldestelle Baden-Württemberg), German like the line it stands under — the tools state it
      // on every answer the row's feed gave, and the site prints it under that credit.
      // `altered`: the line a source prescribes for OUR summary of its values instead of `text` (the DWD's
      // "Datenbasis: …, zusammengefasst", which carries no "Quelle:"); the site's summarised live answers use it (#744 C1).
      // `verbatim`: the publisher binds the WORDING of what is shown — the RVWD's "ungekürzt und nur aktuell"
      // (`currentAndUnabridged`, #454 C1). Not every condition does: KVB's no-warranty sentence (#487) is a
      // condition and binds no message text, so the site's verbatim rule reads this flag, never `condition`.
      // `parts`: the line split at the words its licensor prescribes as links (GN250: "BKG" and
      // "dl-de/by-2-0", data-steward ruling 2026-10-07), or null for the generic form.
      .map(([id, row]) => ({ id, text: row.text, url: row.url, licence: licenceTextOf(row), condition: row.conditionNote === undefined ? null : conditionAsRegistered(row.conditionNote.de, "de"), altered: row.altered ?? null, verbatim: row.currentAndUnabridged === true, parts: creditParts(id, row.text) })),
  };
}

export function buildContract(): Contract {
  const was = committed<Contract>("contract.json");
  const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  return {
    tools: was.tools,
    contractReleases: contractReleasesOf(changelog, was.tools.map((t) => t.name)),
    errors: was.errors,
    licenceClasses: Object.fromEntries(Object.entries(ATTRIBUTION as Record<string, AppAny>).filter(([, row]) => !holdsNoData(row)).map(([id, row]) => [id, licenceClassOf(row)])),
    licenceClassesBySourceUrl: classesBySourceUrl(),
  };
}

/** Each register page's licence class, where every row naming it is in one class (`Contract.licenceClassesBySourceUrl`). */
function classesBySourceUrl(): Readonly<Record<string, LicenceClass>> {
  const by = new Map<string, Set<LicenceClass>>();
  for (const row of Object.values(ATTRIBUTION as Record<string, AppAny>)) {
    if (holdsNoData(row) || typeof row.url !== "string" || row.url === "") continue;
    by.set(row.url, (by.get(row.url) ?? new Set<LicenceClass>()).add(licenceClassOf(row)));
  }
  return Object.fromEntries([...by].filter(([, cs]) => cs.size === 1).map(([url, cs]) => [url, [...cs][0]!] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cat = buildCatalogue();
  if (cat.tools.length === 0 || cat.prompts.length === 0 || cat.resources.length === 0 || cat.notCovered.length === 0 || cat.credits.length === 0) {
    console.error(`✗ the catalogue holds ${cat.tools.length} tools, ${cat.prompts.length} prompts, ${cat.resources.length} resources, ${cat.notCovered.length} not-covered lines, ${cat.credits.length} credit lines — refusing to write an empty catalogue`);
    process.exit(2);
  }
  writeFileSync(join(here, "..", "src", "generated", "catalogue.json"), `${JSON.stringify(cat, null, 2)}\n`);
  const contract = buildContract();
  writeFileSync(join(here, "..", "src", "generated", "contract.json"), `${JSON.stringify(contract, null, 2)}\n`);
  console.log(`✓ catalogue.json: ${cat.tools.length} tools, ${cat.prompts.length} prompts, ${cat.resources.length} resources, release ${cat.release.version}`);
  process.exit(0);
}
