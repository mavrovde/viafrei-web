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
