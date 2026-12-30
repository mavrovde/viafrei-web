/**
 * What a source's note warns of, in kinds (data-steward 2026-12-30, "notes by kind"): the note stands whole inside the
 * card's closed line of sources, and in view stand only the few words of its kinds. Until the API states the kinds of a
 * note, they are read from its own words, German or English, never from its source. A note without a known kind has none:
 * it stands whole in view until the steward gives it one.
 */
/** In the order their words are said. */
export const CAUTIONS = ["unverified", "uncertain", "no_warranty", "may_change", "no_permit", "permit_needed", "signs_decide", "not_for_navigation", "consumer_only"] as const;
export type Caution = (typeof CAUTIONS)[number];

const WORDS: Readonly<Record<Caution, RegExp>> = {
  unverified: /\bungeprüfte?n?\b|\bunverified\b/iu,
  uncertain: /\bunvollständig oder veraltet\b|\bincomplete or out of date\b|\bkeinen Anspruch auf Vollständigkeit oder Richtigkeit\b|\bno claim to be complete or correct\b|\bkönnen die tatsächlichen \p{L}+ abweichen\b|\bkeine verlässliche oder exakte Vorhersage\b/iu,
  no_warranty: /\b(?:ohne(?: jede)?|keine) Gewähr\b|\b(?:without any|no) warranty\b/iu,
  may_change: /\bkurzfristig geplant und oft geändert\b|\bplanned at short notice and often changed\b/iu,
  no_permit: /\bersetz(?:t|en) weder eine Genehmigung\b|\breplaces? neither a permit\b/iu,
  permit_needed: /\bist keine Erlaubnis\b|\bis (?:no|not a) permit\b/iu,
  signs_decide: /\b(?:allein|gilt) die Beschilderung vor Ort\b|\bsigns on site (?:apply|are binding|say)\b/iu,
  not_for_navigation: /\bweder für Navigation\b|\bnicht für die Routenführung\b|\bnot (?:suitable )?for (?:navigation|route guidance)\b/iu,
  consumer_only: /\bVerbraucherinformation\b|\bInformation von Verbraucherinnen und Verbrauchern\b|\bfor consumer information\b/iu,
};
/** Who answers for the data, or under which rules it is published: nothing a reader has to be warned of. */
const LEGAL_FRAME = /\bNutzungsbedingung ist die RVWD\b|\bcondition of use is the RVWD\b|^Für die Richtigkeit und Vollständigkeit der Angaben sind .* verantwortlich\.$|\bresponsible for the accuracy and completeness of the information\b|Übertragung ins Internet gelegentlich aus Datenschutzgründen\b|\binternet transmission is occasionally stopped\b/u;

/** The kinds of a note, none for one on the legal frame alone; null for one whose words name no kind. */
export function cautionsOf(note: string): readonly Caution[] | null {
  const said = CAUTIONS.filter((k) => WORDS[k].test(note));
  return said.length > 0 ? said : LEGAL_FRAME.test(note) ? [] : null;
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
