/**
 * The notes the sources' register held on 2026-12-30, copied here in German and English, against the data steward's table of
 * kinds. The copy does not follow the register: a note that is new there, or reworded, is not caught by this test. What
 * keeps it safe is the rule itself, held below: a statement of no known kind leaves its note whole in view.
 */
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { ownNotesHtml } from "../src/shared/credit-lines.js";
import { noteHtml } from "../src/shared/credit-notes.js";
import { type Caution, CAUTIONS, cautionsIn, cautionsOf, isNoticeNote } from "../src/shared/note-kinds.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const NOTES: readonly (readonly [readonly Caution[], string, ...string[]])[] = [
  [["unverified"], "Die Daten der Glättemeldeanlagen stellen ungeprüfte Punktmessungen dar und spiegeln nicht die Verhältnisse auf einem Straßenabschnitt wider. Es besteht kein Anspruch auf regelmäßige und vollständige Datenlieferungen.", "The road-weather station data are unverified point measurements and do not reflect conditions on a road section; there is no entitlement to regular and complete deliveries."],
  [["unverified"], "Freie Plätze der Hamburger Parkhäuser: „Diese Echtzeitdaten sind ungeprüft.“ (Freie und Hansestadt Hamburg)", "Free spaces of the Hamburg car parks: the publisher states „Diese Echtzeitdaten sind ungeprüft.“ — these real-time figures are unverified."],
  [["unverified"], "The road-weather station data are unverified point measurements and do not reflect conditions on a road section; there is no entitlement to regular and complete deliveries. Binding original: „Die Daten der Glättemeldeanlagen stellen ungeprüfte Punktmessungen dar und spiegeln nicht die Verhältnisse auf einem Straßenabschnitt wider. Es besteht kein Anspruch auf regelmäßige und vollständige Datenlieferungen.“"],
  [["uncertain", "no_warranty"], "Lkw-Stellplatzbelegung: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek. Die Angaben können ungenau, unvollständig oder veraltet sein; keine Gewähr. Es gelten die Nutzungsbedingungen, Abschnitt 2: https://viafrei.de/terms#sid", "Truck-parking occupancy: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek. The figures may be inaccurate, incomplete or out of date; no warranty. ViaFrei's terms of use, section 2, apply: https://viafrei.de/en/terms#sid"],
  [["uncertain"], "Die bereitgestellten Daten dienen ausschließlich als Hilfsmittel zur Identifizierung belegten Parkraums und ermöglichen keine verlässliche oder exakte Vorhersage über tatsächlich verfügbare Stellplätze oder Parkstände."],
  [["uncertain"], "Freie Plätze Dortmund: „Bei Störungen können die tatsächlichen Belegungszahlen abweichen! Bitte beachten Sie daher den aktuellen Zeitstempel der Daten.“ (Stadt Dortmund)", "Free spaces in Dortmund: the publisher states „Bei Störungen können die tatsächlichen Belegungszahlen abweichen!“ — during a fault of the guidance system the real figures may differ; mind the time of each reading."],
  [["uncertain", "not_for_navigation"], "Die hier vorliegenden Daten erheben keinen Anspruch auf Vollständigkeit oder Richtigkeit. Sie sind auch von keiner rechtlichen oder amtlichen Bedeutung. Die Daten sind weder für Navigation noch für ähnliche Zwecke geeignet.", "The data make no claim to be complete or correct. They have no legal or official meaning either. The data are not suitable for navigation or similar purposes (our translation of the publisher's notice)."],
  [["no_warranty"], "Die Kölner Verkehrs-Betriebe AG stellt die Daten ohne jede Gewähr bereit.", "Kölner Verkehrs-Betriebe AG provides the data without any warranty."],
  [["may_change", "no_permit"], "Geplante Arbeitsstellen kürzerer Dauer werden kurzfristig geplant und oft geändert; sie ersetzen weder eine Genehmigung für Großraum- und Schwertransporte noch die Wegkontrolle vor Fahrtantritt.", "Planned short-duration roadworks are planned at short notice and often changed; they replace neither a permit for oversize and heavy transports nor the route check before setting off (our translation of the publisher's note)."],
  [["permit_needed", "signs_decide"], "Das Großraum- und Schwertransport-Netz hilft beim Antrag in VEMAGS und ist keine Erlaubnis: ein Großraum- oder Schwertransport braucht seine eigene Erlaubnis oder Genehmigung (§ 29 Abs. 3, § 46 Abs. 1 StVO), und es gilt die Beschilderung vor Ort.", "The oversize and heavy transport network helps with an application in VEMAGS and is no permit: an oversize or heavy transport needs its own permit or authorisation (§ 29(3), § 46(1) StVO), and the signs on site apply."],
  [["signs_decide", "not_for_navigation"], "Höhen und Gewichte der VMZ Bremen stehen hier so, wie sie veröffentlicht sind (gelesen am 28.12.2026). Verbindlich ist allein die Beschilderung vor Ort; die Daten sind nicht für die Routenführung bestimmt. Fehlt eine Angabe, heißt das nicht, dass keine Beschränkung besteht.", "VMZ Bremen's heights and weights are shown as published (read on 28 December 2026). Only the signs on site are binding; the data is not for route guidance. A missing entry does not mean there is no restriction."],
  [["signs_decide"], "Lkw-Verbote stehen hier als Information, nicht als Rechtsberatung: wen und wann ein Verbot bindet, sagt allein die Beschilderung vor Ort.", "Lorry bans are shown here as information, not legal advice: only the signs on site say whom and when a ban binds."],
  [["consumer_only"], "Hinweis zu den Kraftstoffpreisdaten (MTS-K): Diese Daten dürfen ausschließlich zum Zweck der Verbraucherinformation verwendet werden; daher ist insbesondere eine Verwendung der Daten zur Information der Mineralölwirtschaft und/oder ihrer IT-Dienstleister nicht erlaubt."],
  [["read_time"], "Verkehrslage laut Stadt Köln. Die Stadt nennt keine Messzeit: Die Uhrzeit ist die unseres letzten Abrufs, bei dem sich ein Wert geändert hatte.", "Traffic state according to the City of Köln. The city gives no time of measurement: the time shown is that of our last read in which a value had changed."],
  [["zone_unknown"], "Achtung: Für St. Ingbert liegt uns keine Umweltzonen-Grenze vor. Daraus folgt NICHT, dass Sie dort ohne Plakette fahren dürfen — es kann dort eine Umweltzone geben; maßgeblich ist die Beschilderung (Zeichen 270.1), die vollständige Liste der Zonen führt das Umweltbundesamt.", "Caution: we hold no low-emission-zone boundary for St. Ingbert. That does NOT mean you may drive there without a plaque — there may be a zone; the signs (sign 270.1) decide, and the Umweltbundesamt keeps the complete list of zones."],
  // the legal frame alone
  [[], "Amtliche Meldungen des Verkehrswarndienstes der Landesmeldestelle Baden-Württemberg, veröffentlicht auf Grundlage der Rahmenrichtlinie für den Verkehrswarndienst (RVWD); Nutzungsbedingung ist die RVWD. Der Meldungstext wird ungekürzt und nur aktuell wiedergegeben.", "Official traffic-warning-service (Verkehrswarndienst) messages of the Landesmeldestelle Baden-Württemberg, published under the Rahmenrichtlinie für den Verkehrswarndienst (RVWD); the condition of use is the RVWD. The message text is shown unabridged and only while current."],
  [[], "Für die Richtigkeit und Vollständigkeit der Angaben sind die angeschlossenen, jeweils zuständigen Verkehrsbehörden verantwortlich.", "The connected traffic authorities responsible in each case are responsible for the accuracy and completeness of the information (our translation of the publisher's condition of use)."],
  [[], "„… wird die Übertragung ins Internet gelegentlich aus Datenschutzgründen von der Verkehrsleitzentrale unterbunden, sodass die Kamerabilder für Außenstehende nicht zuverlässig 24h am Tag verfügbar sind.“ (Freie und Hansestadt Hamburg)", "The publisher states that the internet transmission is occasionally stopped by the Verkehrsleitzentrale for data-protection reasons, so the camera images are not reliably available 24 hours a day („… nicht zuverlässig 24h am Tag verfügbar …“)."],
];

describe("the kinds of a note", () => {
  it.each(NOTES.map(([kinds, ...texts]) => ({ kinds, texts })))("$kinds", ({ kinds, texts }) => {
    for (const x of texts) expect(cautionsOf(x), x).toEqual(kinds);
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
    for (const lang of LIVE_LANGS) for (const [kinds, , en] of NOTES) if (en !== undefined) {
      const html = noteHtml({ lang, meta: {} }, en);
      const [tag] = /^<span[^>]*>/u.exec(html) ?? [""];
      expect(cautionsIn(tag, html.replace(/<[^>]+>/gu, "")), `${lang}: ${html}`).toEqual(kinds);
    }
  });
  it("each has its few words in every language, no two the same", () => {
    for (const lang of LIVE_LANGS) {
      const { caution } = BLOCKS_COPY[lang].sources;
      expect(Object.keys(caution).sort(), lang).toEqual([...CAUTIONS].sort());
      expect(new Set(Object.values(caution)).size, lang).toBe(CAUTIONS.length);
      const { about } = BLOCKS_COPY[lang].sources;
      expect(new Set(Object.values(about)).size, lang).toBe(4);
    }
  });
});
