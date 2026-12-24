/**
 * The API's own texts in German for a German read (the contract's `lang`: "the answer's own texts (source notes, rules
 * texts, notices) are German for de and English for every other"). The recordings the world is built from were read in
 * English, so a German page over them printed English notes the API never sends it. Each pair below is the register's
 * own (`conditionNote` de/en of the attribution register the API serves, ViaFrei's speed-camera notice in the site's
 * copy); a note that quotes its binding original („…“) is that original in German. Nothing here is invented.
 */
import { BLOCKS_COPY } from "../src/blocks/copy.js";

const squashed = (t: string): string => t.replace(/\s+/gu, " ").trim();

/** English as recorded → the register's German. */
const GERMAN: ReadonlyMap<string, string> = new Map(
  [
    [BLOCKS_COPY.en.place.speed.notice, BLOCKS_COPY.de.place.speed.notice],
    ["Kölner Verkehrs-Betriebe AG provides the data without any warranty.", "Die Kölner Verkehrs-Betriebe AG stellt die Daten ohne jede Gewähr bereit."],
    [
      "Planned short-duration roadworks are planned at short notice and often changed; they replace neither a permit for oversize and heavy transports nor the route check before setting off (our translation of the publisher's note).",
      "Geplante Arbeitsstellen kürzerer Dauer werden kurzfristig geplant und oft geändert; sie ersetzen weder eine Genehmigung für Großraum- und Schwertransporte noch die Wegkontrolle vor Fahrtantritt.",
    ],
    [
      "The connected traffic authorities responsible in each case are responsible for the accuracy and completeness of the information (our translation of the publisher's condition of use).",
      "Für die Richtigkeit und Vollständigkeit der Angaben sind die angeschlossenen, jeweils zuständigen Verkehrsbehörden verantwortlich.",
    ],
    [
      "The data make no claim to be complete or correct. They have no legal or official meaning either. The data are not suitable for navigation or similar purposes (our translation of the publisher's notice).",
      "Die hier vorliegenden Daten erheben keinen Anspruch auf Vollständigkeit oder Richtigkeit. Sie sind auch von keiner rechtlichen oder amtlichen Bedeutung. Die Daten sind weder für Navigation noch für ähnliche Zwecke geeignet.",
    ],
    [
      "Free spaces in Dortmund: the publisher states „Bei Störungen können die tatsächlichen Belegungszahlen abweichen!“ — during a fault of the guidance system the real figures may differ; mind the time of each reading.",
      "Freie Plätze Dortmund: „Bei Störungen können die tatsächlichen Belegungszahlen abweichen! Bitte beachten Sie daher den aktuellen Zeitstempel der Daten.“ (Stadt Dortmund)",
    ],
    [
      "Free spaces of the Hamburg car parks: the publisher states „Diese Echtzeitdaten sind ungeprüft.“ — these real-time figures are unverified.",
      "Freie Plätze der Hamburger Parkhäuser: „Diese Echtzeitdaten sind ungeprüft.“ (Freie und Hansestadt Hamburg)",
    ],
    [
      "The publisher states that the internet transmission is occasionally stopped by the Verkehrsleitzentrale for data-protection reasons, so the camera images are not reliably available 24 hours a day („… nicht zuverlässig 24h am Tag verfügbar …“).",
      "„… wird die Übertragung ins Internet gelegentlich aus Datenschutzgründen von der Verkehrsleitzentrale unterbunden, sodass die Kamerabilder für Außenstehende nicht zuverlässig 24h am Tag verfügbar sind.“ (Freie und Hansestadt Hamburg)",
    ],
    [
      "Lorry bans are shown here as information, not legal advice: only the signs on site say whom and when a ban binds.",
      "Lkw-Verbote stehen hier als Information, nicht als Rechtsberatung: wen und wann ein Verbot bindet, sagt allein die Beschilderung vor Ort.",
    ],
    [
      "VMZ Bremen's heights and weights are shown as published (read on 2026-12-21). Only the signs on site are binding; the data is not for route guidance. A missing entry does not mean there is no restriction.",
      "Höhen und Gewichte der VMZ Bremen stehen hier so, wie sie veröffentlicht sind (gelesen am 2026-12-21). Verbindlich ist allein die Beschilderung vor Ort; die Daten sind nicht für die Routenführung bestimmt. Fehlt eine Angabe, heißt das nicht, dass keine Beschränkung besteht.",
    ],
    [
      "The oversize and heavy transport network helps with an application in VEMAGS and is no permit: an oversize or heavy transport needs its own permit or authorisation (§ 29(3), § 46(1) StVO), and the signs on site apply. The network is the LBV's compilation of the routes most often needed; it names no permitted dimensions, weights or axle loads, and the route a transport may take is the one its permit sets.",
      "Das Großraum- und Schwertransport-Netz hilft beim Antrag in VEMAGS und ist keine Erlaubnis: ein Großraum- oder Schwertransport braucht seine eigene Erlaubnis oder Genehmigung (§ 29 Abs. 3, § 46 Abs. 1 StVO), und es gilt die Beschilderung vor Ort. Das Netz ist die Zusammenstellung des LBV der am häufigsten benötigten Strecken; es nennt keine zulässigen Maße, Gewichte oder Achslasten, und welche Strecke ein Transport fahren darf, legt seine Erlaubnis fest.",
    ],
    [
      "Official traffic-warning-service (Verkehrswarndienst) messages of the Landesmeldestelle Baden-Württemberg, published under the Rahmenrichtlinie für den Verkehrswarndienst (RVWD); the condition of use is the RVWD. The message text is shown unabridged and only while current.",
      "Amtliche Meldungen des Verkehrswarndienstes der Landesmeldestelle Baden-Württemberg, veröffentlicht auf Grundlage der Rahmenrichtlinie für den Verkehrswarndienst (RVWD); Nutzungsbedingung ist die RVWD. Der Meldungstext wird ungekürzt und nur aktuell wiedergegeben.",
    ],
  ].map(([en, de]) => [squashed(en ?? ""), de ?? ""]),
);

/** A note that carries its binding German original: that original. */
const BINDING = /Binding original: „([^“]+)“\.?$/u;

/** One recorded note as the API says it in German. */
export function germanNote(note: string): string {
  const b = BINDING.exec(note);
  return b?.[1] ?? GERMAN.get(squashed(note)) ?? note;
}

/** A `{ condition, purpose }` notes object, its notes in German. */
function notesInGerman(n: unknown): unknown {
  if (typeof n !== "object" || n === null || Array.isArray(n)) return n;
  const out: Record<string, unknown> = { ...n };
  for (const k of ["condition", "purpose"]) {
    const v = out[k];
    if (Array.isArray(v)) out[k] = v.map((x: unknown) => (typeof x === "string" ? germanNote(x) : x));
  }
  return out;
}

/** Every `meta.notes` and `meta.notesByFamily` of an answer (a bundle's cards too), its notes in German: the same shape, only note texts change. */
export function inGerman<T>(body: T): T;
export function inGerman(body: unknown): unknown {
  if (Array.isArray(body)) return body.map(inGerman);
  if (typeof body !== "object" || body === null) return body;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (k === "notes") out[k] = notesInGerman(v);
    else if (k === "notesByFamily" && typeof v === "object" && v !== null) out[k] = Object.fromEntries(Object.entries(v).map(([f, n]) => [f, notesInGerman(n)]));
    else out[k] = inGerman(v);
  }
  return out;
}
