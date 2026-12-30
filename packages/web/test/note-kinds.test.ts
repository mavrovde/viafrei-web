/**
 * Every note the sources' register holds, whole, against the data steward's table of kinds. The notes are read from one
 * recorded file (`fixtures/source-notes.json`), and the copies the site itself carries of a note are held against it: a note
 * reworded there is seen here. A note the register changes after the recording is not, until the file is recorded again;
 * what keeps that safe is the rule itself, held below: a statement of no known kind leaves its note whole in view.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import { ownNotesHtml } from "../src/shared/credit-lines.js";
import { noteHtml } from "../src/shared/credit-notes.js";
import { AT_FIGURE, type Caution, cautionsIn, cautionsOf, isNoticeNote } from "../src/shared/note-kinds.js";
import { LIVE_LANGS } from "../src/site/pages.js";

type Recorded = { readonly notes: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> };
const RECORDED = (JSON.parse(readFileSync(new URL("./fixtures/source-notes.json", import.meta.url), "utf8")) as Recorded).notes;
/** The steward's ruling by source; "credit": the note is one, no caution. */
const RULED: Readonly<Record<string, readonly Caution[] | "credit">> = {
  "dwd-cap-en": "credit",
  dwd_road: ["unverified"],
  hh_parkhaeuser: ["unverified"],
  hh_verkehrskameras: [],
  koeln_verkehrsaufkommen: ["read_time"],
  kvb_lifts: ["no_warranty"],
  lorry_bast_langlkw: ["uncertain", "not_for_navigation"],
  lorry_dresden_verbotszonen: ["signs_decide"],
  lorry_hb_durchfahrtshoehen: ["signs_decide", "not_for_navigation"],
  lorry_hh_gst_netz: ["permit_needed", "signs_decide"],
  mobilithek_sperrinfosys_sn: [],
  mobilithek_traffic_bw: [],
  park_dortmund_portal: ["uncertain"],
  roadworks_akd: ["may_change", "no_permit"],
  tankerkoenig: ["consumer_only"],
  truckpark_sid_dyn: ["uncertain", "no_warranty"],
  truckpark_sid_dyn_purpose: ["uncertain"],
};
/** Our own warning beside a zone, as an answer words it. */
const ZONE = [
  "Achtung: Für St. Ingbert liegt uns keine Umweltzonen-Grenze vor. Daraus folgt NICHT, dass Sie dort ohne Plakette fahren dürfen — es kann dort eine Umweltzone geben; maßgeblich ist die Beschilderung (Zeichen 270.1), die vollständige Liste der Zonen führt das Umweltbundesamt.",
  "Caution: we hold no low-emission-zone boundary for St. Ingbert. That does NOT mean you may drive there without a plaque — there may be a zone; the signs (sign 270.1) decide, and the Umweltbundesamt keeps the complete list of zones.",
];
const NOTES: readonly (readonly [readonly Caution[], ...string[]])[] = [
  ...Object.entries(RULED).flatMap(([id, kinds]) => (kinds === "credit" ? [] : [[kinds, ...Object.values(RECORDED[id] ?? {}).flat()] as const])),
  [["zone_unknown"], ...ZONE],
];

describe("the kinds of a note", () => {
  it.each(NOTES.map(([kinds, ...texts]) => ({ kinds, texts })))("$kinds", ({ kinds, texts }) => {
    for (const x of texts) expect(cautionsOf(x), x).toEqual(kinds);
  });
  it("every recorded note is ruled on, and the site's own copies of a note are the recorded ones, word for word", () => {
    expect(Object.keys(RECORDED).sort()).toEqual(Object.keys(RULED).sort());
    for (const [id, kinds] of Object.entries(RULED)) if (kinds === "credit") for (const x of Object.values(RECORDED[id]!).flat()) expect(isNoticeNote(x), x).toBe(true);
    const all = Object.values(RECORDED).flatMap((x) => Object.values(x).flat());
    for (const c of catalogue.credits) if (c.condition !== null) expect(all, c.id).toContain(c.condition);
    for (const lang of ["de", "en"] as const) {
      const { lorry } = BLOCKS_COPY[lang].place;
      for (const x of [lorry.heavyTransportNote, lorry.banNote, lorry.hbCondition]) expect(all, x).toContain(x);
    }
  });
  it("what the site says of a source in its own words has them too", () => {
    const { place, mw, state } = BLOCKS_COPY.de;
    const own = { notice: place.lorry.notice, bremen: place.lorry.hbCondition, bans: place.lorry.banNote, heavy: place.lorry.heavyTransportNote, along: mw.lorry.note, short: state.akd.note };
    expect(Object.fromEntries(Object.entries(own).map(([k, x]) => [k, cautionsOf(x)]))).toEqual({
      notice: ["uncertain", "not_for_navigation"], bremen: ["signs_decide", "not_for_navigation"], bans: ["signs_decide"], heavy: ["permit_needed", "signs_decide"],
      along: ["signs_decide", "not_for_navigation"], short: ["may_change", "no_permit"],
    });
    const html = ownNotesHtml("fr", [{ html: "Sans garantie.", german: "Ohne Gewähr." }]);
    expect(html).toBe('<p class="credit credit--note" data-lang="fr"><span class="credit__note" lang="fr" data-kinds="no_warranty">Sans garantie.</span> <span class="credit__note" lang="de">Ohne Gewähr.</span></p>');
    expect(ownNotesHtml("de", [{ html: "Ohne Gewähr.", german: "Ohne Gewähr." }])).toBe('<p class="credit credit--note" data-lang="de"><span class="credit__note" lang="de">Ohne Gewähr.</span></p>');
  });
  it("a wording nobody ruled on has none, and a credit is no caution", () => {
    expect(cautionsOf("Alle Zeiten vorläufig.")).toBeNull();
    expect(isNoticeNote("© GeoBasis-DE / BKG 2021 (Daten modifiziert)")).toBe(true);
    expect(isNoticeNote("Daten: © Stadt")).toBe(false);
  });
  it("a second warning behind a known one, or a known one reworded, leaves the note without a kind", () => {
    for (const x of [
      "Die Stadt Muster stellt die Daten ohne jede Gewähr bereit. Die Zeiten sind Schätzungen und dürfen nicht zur Fahrtplanung verwendet werden.",
      "The city provides the data without any warranty; the times are estimates and must not be used to plan a journey.",
      "Geplante Arbeitsstellen kürzerer Dauer werden kurzfristig geplant und oft geändert; eine Genehmigung für Schwertransporte ist weiter nötig.",
    ]) expect(cautionsOf(x), x).toBeNull();
    // every note of the table with one more sentence nobody ruled on
    for (const [, ...texts] of NOTES) for (const x of texts) expect(cautionsOf(`${x} Alle Zeiten sind vorläufig.`), x).toBeNull();
  });
  it("a note the site says in its own words keeps the kinds of the original", () => {
    for (const lang of LIVE_LANGS) for (const [kinds, ...texts] of NOTES) for (const en of texts) {
      const html = noteHtml({ lang, meta: {} }, en);
      const [tag] = /^<span[^>]*>/u.exec(html) ?? [""];
      expect(cautionsIn(tag, html.replace(/<[^>]+>/gu, "")), `${lang}: ${html}`).toEqual(kinds);
    }
  });
  it("each that stands in view has its few words in every language, no two the same", () => {
    for (const lang of LIVE_LANGS) {
      const { caution } = BLOCKS_COPY[lang].sources;
      // those a line of sources may say, and the one a card says at its zones
      expect(Object.keys(caution).sort(), lang).toEqual([...AT_FIGURE, "zone_unknown"].sort());
      expect(new Set(Object.values(caution)).size, lang).toBe(AT_FIGURE.length + 1);
    }
  });
});
