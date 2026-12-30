/**
 * What a source's note warns of, in kinds (data-steward 2026-12-30, "notes by kind"): the note stands whole inside the
 * card's closed line of sources, and in view stand only the few words of its kinds. Until the API states the kinds of a
 * note, they are read from its own words, German or English, never from its source. A note without a known kind has none:
 * it stands whole in view until the steward gives it one.
 */
/** In the order their words are said. */
export const CAUTIONS = ["unverified", "uncertain", "no_warranty", "may_change", "no_permit", "permit_needed", "signs_decide", "not_for_navigation", "consumer_only", "read_time", "zone_unknown"] as const;
export type Caution = (typeof CAUTIONS)[number];

const WORDS: Readonly<Record<Caution, RegExp>> = {
  unverified: /\bungeprüfte?n?\b|\bunverified\b/iu,
  uncertain: /\bunvollständig oder veraltet\b|\bincomplete or out of date\b|\bkeinen Anspruch auf Vollständigkeit oder Richtigkeit\b|\bno claim to be complete or correct\b|\bkönnen die tatsächlichen \p{L}+ abweichen\b|\bkeine verlässliche oder exakte Vorhersage\b/iu,
  no_warranty: /\b(?:ohne(?: jede)?|keine) Gewähr\b|\bkeine Garantie\b|\b(?:without any|no) warranty\b/iu,
  may_change: /\bkurzfristig geplant und oft geändert\b|\bplanned at short notice and often changed\b/iu,
  no_permit: /\bersetz(?:t|en) weder eine Genehmigung\b|\breplaces? neither a permit\b/iu,
  permit_needed: /\bist keine Erlaubnis\b|\bis (?:no|not a) permit\b/iu,
  signs_decide: /\b(?:allein|gilt) die Beschilderung vor Ort\b|\bsigns on site (?:apply|are binding|say)\b/iu,
  not_for_navigation: /\bweder für Navigation\b|\bnicht für die Routenführung\b|\bnot (?:suitable )?for (?:navigation|route guidance)\b/iu,
  consumer_only: /\bVerbraucherinformation\b|\bInformation der Mineralölwirtschaft\b|\bInformation von Verbraucherinnen und Verbrauchern\b|\bfor consumer information\b/iu,
  read_time: /\bnennt keine Messzeit\b|\bgives no time of measurement\b/iu,
  // our own warning: the sentence on the zone says its words itself (`data-said`)
  zone_unknown: /\bliegt uns keine Umweltzonen-Grenze vor\b|\bohne Plakette fahren dürfen\b|\bvollständige Liste der Zonen führt das Umweltbundesamt\b|\bwe hold no low-emission-zone boundary\b|\bdrive there without a plaque\b|\bkeeps the complete list of zones\b/iu,
};
/** Who answers for the data, or under which rules it is published: nothing a reader has to be warned of. */
const LEGAL_FRAME = /\bveröffentlicht auf Grundlage der Rahmenrichtlinie\b|\bpublished under the Rahmenrichtlinie\b|\bNutzungsbedingung ist die RVWD\b|\bcondition of use is the RVWD\b|^Für die Richtigkeit und Vollständigkeit der Angaben sind .* verantwortlich\.$|\bresponsible for the accuracy and completeness of the information\b|Übertragung ins Internet gelegentlich aus Datenschutzgründen\b|\binternet transmission is occasionally stopped\b/u;

/** What the steward read beside a kind and found nothing to warn of: where the data is from, how it is printed, where more stands. */
const HARMLESS: readonly RegExp[] = [
  /^\([^()]*\)\.?$/u,
  /\bvia Mobilithek\.$/u,
  /\bkein Anspruch auf regelmäßige und vollständige Datenlieferungen\.$|\bno entitlement to regular and complete deliveries\.$/u,
  /^Es gelten die Nutzungsbedingungen, Abschnitt 2: \S+$|^ViaFrei's terms of use, section 2, apply: \S+$/u,
  /^Bitte beachten Sie daher den aktuellen Zeitstempel der Daten\.$|^mind the time of each reading\.$/u,
  /^Sie sind auch von keiner rechtlichen oder amtlichen Bedeutung\.$|^They have no legal or official meaning either\.$/u,
  /^Höhen und Gewichte der VMZ Bremen stehen hier so, wie sie veröffentlicht sind\b|^VMZ Bremen's heights and weights are shown as published\b/u,
  /^Fehlt eine Angabe, heißt das nicht, dass keine Beschränkung besteht\.$|^A missing entry does not mean there is no restriction\.$/u,
  /^Das Netz ist die Zusammenstellung des LBV\b|^es nennt keine zulässigen Maße, Gewichte oder Achslasten\b/u,
  /^The network is the LBV's compilation\b|^it names no permitted dimensions, weights or axle loads\b/u,
  /^Der Meldungstext wird ungekürzt und nur aktuell wiedergegeben\.$|^The message text is shown unabridged and only while current\.$/u,
  /^Verkehrslage laut Stadt [\p{L} -]+\.$|^Traffic state according to the City of [\p{L} -]+\.$/u,
];
/** The marks of a quotation around one, with the words an answer in English leads the original in by. */
const QUOTED = /^(?:Binding original: )?[„“"]|[“”"]+$/gu;
/** Where a statement ends: after a semicolon, or after a full stop before a capital letter, a quotation or a bracket; "St. Ingbert" is one. */
const ENDS = /(?<=;)\s+|(?<=[.!?][“”"]?)(?<!\bSt\.)\s+(?=[\p{Lu}„“"(])/u;

/**
 * The kinds of a note, none for one on the legal frame alone; null for one that says anything whose kind is not known.
 * It is judged statement by statement, so that a second warning behind a known one is not taken inside unread. Its limit: a
 * statement ends at a full stop or a semicolon, so a second warning behind a comma or a dash is taken inside with the first.
 */
export function cautionsOf(note: string): readonly Caution[] | null {
  const statements = note.trim().split(ENDS).map((x) => x.replace(QUOTED, "")).map((x) => ({ said: CAUTIONS.filter((k) => WORDS[k].test(x)), frame: LEGAL_FRAME.test(x), harmless: HARMLESS.some((re) => re.test(x)) }));
  if (statements.some((x) => x.said.length === 0 && !x.frame && !x.harmless)) return null;
  const said = new Set(statements.flatMap((x) => x.said));
  return said.size > 0 || statements.some((x) => x.frame) ? CAUTIONS.filter((k) => said.has(k)) : null;
}
/** What a note's kinds are about, for one whose publisher nobody states: a word for its data stands before them (`sources.about`). */
export function aboutOf(kinds: readonly Caution[]): "works" | "heavy" | "lorry" | "data" {
  if (kinds.includes("may_change") || kinds.includes("no_permit")) return "works";
  if (kinds.includes("permit_needed")) return "heavy";
  return kinds.includes("signs_decide") ? "lorry" : "data";
}
/** A note that is a credit and no caution: "© …". */
export const isNoticeNote = (note: string): boolean => /^© /u.test(note);

/** The kinds as an attribute says them, for a note printed in our own translation; "" for none known. */
export const kindsAttr = (note: string): string => {
  const kinds = cautionsOf(note);
  return kinds === null ? "" : ` data-kinds="${kinds.length === 0 ? "legal_frame" : kinds.join(" ")}"`;
};
/** What `kindsAttr` wrote, or the note's own words say. */
export function cautionsIn(attrs: string, note: string): readonly Caution[] | null {
  const said = / data-kinds="([^"]*)"/u.exec(attrs)?.[1];
  return said === undefined ? cautionsOf(note) : CAUTIONS.filter((k) => said.split(" ").includes(k));
}
