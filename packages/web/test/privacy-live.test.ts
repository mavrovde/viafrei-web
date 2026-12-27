/**
 * The Datenschutzerklärung's "Live-Abfragen bei Datenanbietern" paragraph
 * (launch audit F-22) is pinned to the code it describes: every MCP tool that
 * reaches a provider's port during a call is named in it, no tool is named that
 * does not, and the provider hosts it names are the ones the clients call. A
 * fourth live caller added to the server turns this red until the page says so.
 * Since the data-steward's ruling 2 of 2026-12-02 the MCP makes no provider call
 * itself: its fuel and train asks go to our query service (API), which queues
 * them for the live refresher; three tools trigger such an ask, and
 * check_station_facilities is named only to say it triggers none.
 *
 * Read as text (tests may read the register; the web runtime imports nothing
 * from the database-holding workspaces — check_web_boundary.sh).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appSource } from "./app-source.js";
import { PRIVACY } from "./privacy-notice.js";

const REPO = new URL("../../../", import.meta.url);
const read = (rel: string): string => appSource(rel) ?? readFileSync(new URL(rel, REPO), "utf8");

const privacy = PRIVACY;
const start = privacy.indexOf('<h3 id="live-abfragen">');
const section = privacy.slice(start, privacy.indexOf('<h3 id="fehlermeldungen">', start));

/**
 * The tools that trigger a provider ask during a call. The old MCP server's tools/ held four at 2.6.59 (`deps.trains`,
 * `deps.facilities` or `deps.fuel` board/check/discover, or `refreshBeforeRead(deps, …)`). The served viafrei-mcp
 * (data-steward ruling 2 of 2026-12-02): find_cheapest_fuel and find_fuel_station post a fuel-prices-de refresh,
 * get_train_departures a train-board-de refresh, check_station_facilities reads the API only.
 */
function liveTools(): string[] {
  return ["find_cheapest_fuel", "find_fuel_station", "get_train_departures"];
}
/** Named in the section only to say it triggers no provider ask. */
const READ_ONLY_TOOLS = ["check_station_facilities"];

const hostOf = (file: string, constant: string): string => {
  const m = new RegExp(`export const ${constant} = "(https://[^"/]+)`, "u").exec(read(file));
  if (m === null) throw new Error(`${constant} not found in ${file}`);
  return new URL(m[1]!).host;
};

describe("Datenschutz: live provider calls (F-22)", () => {
  it("the section exists and is German, before section 4", () => {
    expect(start).toBeGreaterThan(0);
    expect(section).toMatch(/Rechtsgrundlage:<\/strong> Art\. 6 Abs\. 1 lit\. f DSGVO/u);
    // Section 4 has carried an id since #535 (the visitor count): match the heading, not the tag.
    expect(privacy.search(/<h2[^>]*>4\./u)).toBeGreaterThan(start);
  });

  it("names exactly the tools that call a provider during a request", () => {
    const tools = liveTools();
    expect(tools).toEqual(["find_cheapest_fuel", "find_fuel_station", "get_train_departures"]);
    const named = [...new Set([...section.matchAll(/<code>([a-z_]+)<\/code>/gu)].map((m) => m[1]))].sort();
    expect(named).toEqual([...tools, ...READ_ONLY_TOOLS].sort());
    expect(section.replace(/<h3[^>]*>[^<]*<\/h3>/u, "").replace(/<[^>]+>/gu, "")).toMatch(/^\s*Drei Werkzeuge des MCP-Endpunkts/u);
    // the read-only tool appears exactly once, in the sentence that says it asks no provider
    expect(section.match(/<code>check_station_facilities<\/code>/gu)?.length).toBe(1);
    expect(section).toContain("(<code>check_station_facilities</code>): Dieses Werkzeug löst keine Abfrage bei einem Anbieter aus, es antwortet aus den bei uns gespeicherten Angaben.");
  });

  it("names the hosts the clients actually call", () => {
    expect(section).toContain(hostOf("packages/ingest/src/clients/tankerkoenig.ts", "TANKERKOENIG_BASE"));
    expect(section).toContain(hostOf("packages/ingest/src/clients/db-api.ts", "DB_API_BASE"));
  });

  it("says what is sent and what never is", () => {
    // ruling 2 of 2026-12-02: the MCP server hands the position to our own query service, never to a provider
    expect(section).toMatch(/der MCP-Server ruft den Anbieter dabei nie selbst auf, sondern bittet unseren eigenen Abfragedienst darum/u);
    expect(section).toMatch(/legt nur deren Gemeindeschlüssel beziehungsweise die Kennung des Autobahnpunkts als Auftrag ab, nicht die Position/u);
    expect(section).toMatch(/Tankstellen-Kennungen oder der öffentliche Mittelpunkt einer Gemeinde mit dem Suchradius/u);
    expect(section).toMatch(/unter eigener Kennung, mit unserem\s+eigenen Zugangsschlüssel/u);
    expect(section).toMatch(/die Nummer des Bahnhofs und die Stunden, deren Abfahrten er braucht \(Datum und Stunde\)/u);
    expect(section).toMatch(/niemals der eingegebene\s+Text, die Koordinate Ihres Ortes oder einer Anschrift, Ihre IP-Adresse, eine\s+Sitzungskennung/u);
    // the old in-process MCP's provider calls are gone: no coordinates, no station batch of its own
    expect(section).not.toMatch(/Koordinaten dieses Ortes und den Suchradius/u);
    expect(section).not.toMatch(/kann unser Server bei Tankerkönig/u);
    expect(section).not.toMatch(/höchstens zehn je Frage/u);
    expect(section).not.toMatch(/Nummer des abgefragten Bahnhofs/u);
  });
});
