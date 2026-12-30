/**
 * Every text that claims "nothing is reported" is said by the one rule (`blocks/quiet.ts`). The texts are found by their
 * German words, so a new one is found too: it has to be read under the rule, be handed to the place that asks it
 * (`HANDED`), or be named here as no claim of the kind (`OTHER`), with the reason.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { BLOCKS, blocksProgram, SRC } from "./blocks-program.js";

const NONE = /(?<![\p{L}\p{N}])(?:kein\p{L}*|nichts|nirgends|ruhig)(?![\p{L}\p{N}])/iu;
const REPORT = /meld|sperrung|(?<!\p{L})stau|baustelle|störung|warnung|ausf[aä]ll|verspätung|in kraft|ruhig/iu;
/** Whether one clause of a text denies a report. */
const claims = (text: string): boolean => text.split(/(?<=[.;–—:])\s/u).some((s) => NONE.test(s) && REPORT.test(s));

type Words = { readonly [key: string]: unknown };
const words = (file: string): Words => JSON.parse(readFileSync(join(SRC, file), "utf8")) as Words;
const texts = (o: Words, at = ""): (readonly [string, string])[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[at + k, v] as const] : typeof v === "object" && v !== null ? texts(v as Words, `${at}${k}.`) : []));
const claimsOf = (o: Words): readonly string[] => texts(o).flatMap(([k, v]) => (claims(v) ? [k] : []));

/** Claims whose words do not tell: "none" in a card, the nouns put after "no". */
const UNSPOKEN = ["mw.page.noneHere", "place.roads.none", "station.live.chipLiftsOk"];

/** Where a claim is read to be handed on as a text, and the function that hears the rule before it is shown. */
const HANDED: Readonly<Record<string, string>> = {
  "blocks/place-cards.ts: place.warnings.clear": "features/place/warnings.ts warningsOf",
  "features/motorway/exit-lead.ts: lead.quiet": "features/motorway/page.ts pageHtml",
  "features/motorway/exit-ways.ts: mw.exitWays.nothing": "features/motorway/page.ts pageHtml",
  "features/motorway/faq.ts: mw.faq.closedNo": "features/motorway/faq.ts faqHtml",
  "features/motorway/faq.ts: mw.faq.jamNo": "features/motorway/faq.ts faqHtml",
  "features/motorway/faq.ts: mw.faq.worksNo": "features/motorway/faq.ts faqHtml",
  "features/motorway/head.ts: mw.seo.quiet": "features/motorway/page.ts pageHtml",
  "features/place/roads.ts: mw.ampel.greenListed": "features/place/roads.ts roadsSummary",
  "features/place/roads.ts: place.roads.none": "features/place/roads.ts roadsSummary",
  "features/situation/lamp.ts: mw.ampel.green": "features/motorway/ampel.ts ampelHtml",
  "features/situation/lamp.ts: mw.ampel.greenListed": "features/motorway/ampel.ts ampelHtml",
};

/** Texts with such words that claim no quiet. */
const OTHER: Readonly<Record<string, readonly string[]>> = {
  "says that figures are missing": ["stationTop.leadAlerts", "place.charging.chargerNone", "place.charging.chargerManyNone", "place.bays.stale", "place.bays.none", "place.bays.permit", "place.city.traffic.noneListed"],
  "says what a figure is not": ["mw.ampel.how.green", "mw.roadWeather.head", "mw.roadWeather.slipNote", "place.city.counts.caveat", "place.city.context.planned"],
  "heads the cards that the rule left empty": ["mw.panels.quiet"],
};

const holdsRule = (n: ts.Node): boolean => (ts.isCallExpression(n) && /^(?:saidOr|isQuiet)$/u.test(n.expression.getText())) || (ts.forEachChild(n, (x) => holdsRule(x) || undefined) ?? false);

/** Whether a condition asks the rule: itself, or by a name given to its answer. */
function asksRule(condition: ts.Node, checker: ts.TypeChecker): boolean {
  if (holdsRule(condition)) return true;
  const named = (n: ts.Node): boolean => {
    if (ts.isIdentifier(n)) {
      const d = checker.getSymbolAtLocation(n)?.valueDeclaration;
      if (d !== undefined && ts.isVariableDeclaration(d) && d.initializer !== undefined && holdsRule(d.initializer)) return true;
    }
    return ts.forEachChild(n, (x) => named(x) || undefined) ?? false;
  };
  return named(condition);
}

/** Whether a text is read as what the rule may say, or in a branch the rule opens. */
function underRule(at: ts.Node, checker: ts.TypeChecker): boolean {
  for (let n = at; !ts.isSourceFile(n.parent); n = n.parent) {
    const p = n.parent;
    if (ts.isCallExpression(p) && p.expression.getText() === "saidOr") return true;
    if (ts.isConditionalExpression(p) && n !== p.condition && asksRule(p.condition, checker)) return true;
    if (ts.isIfStatement(p) && n !== p.expression && asksRule(p.expression, checker)) return true;
    if (ts.isBinaryExpression(p) && n === p.right && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && asksRule(p.left, checker)) return true;
  }
  return false;
}

/** The claims of the blocks' words that the code reads outside the rule: `<file>: <key>`. */
function loose(keys: ReadonlySet<string>): readonly string[] {
  const { program, checker, keyOf } = blocksProgram();
  const found: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAccessExpression(n)) {
      // a group looked up by a name stands for all its texts
      const looked = ts.isElementAccessExpression(n.parent) && n.parent.expression === n;
      const symbol = checker.getSymbolAtLocation(n.name);
      // the first block's own words, which the design package holds
      const head = n.name.text === "nothing" && (symbol?.declarations ?? []).some((d) => d.getSourceFile().fileName.endsWith("page-head-copy.ts"));
      if (head && !underRule(n, checker)) found.push(`${n.getSourceFile().fileName.slice(SRC.length + 1)}: PAGE_HEAD_COPY nothing`);
      for (const key of keyOf(symbol)) {
        const claimed = keys.has(key) || (looked && [...keys].some((k) => k.startsWith(`${key}.`)));
        if (claimed && !underRule(n, checker)) found.push(`${n.getSourceFile().fileName.slice(SRC.length + 1)}: ${key}`);
      }
    }
    ts.forEachChild(n, visit);
  };
  for (const f of program.getSourceFiles()) if (f.fileName.startsWith(SRC) && !f.fileName.endsWith(".json")) visit(f);
  return [...new Set(found)];
}

const parsed = (file: string): ts.SourceFile => ts.createSourceFile(file, readFileSync(join(SRC, file), "utf8"), ts.ScriptTarget.Latest, true);
const declared = (file: string, name: string): ts.Node | undefined => ts.forEachChild(parsed(file), (n) => (ts.isFunctionDeclaration(n) && n.name?.text === name ? n : undefined));

describe("a text that claims nothing is reported", () => {
  const other = new Set(Object.values(OTHER).flat());
  const all = claimsOf(words(BLOCKS));

  it("of the blocks' words: read under the rule, or handed to the function that asks it", () => {
    const keys = new Set([...all.filter((k) => !other.has(k)), ...UNSPOKEN]);
    expect(keys.size).toBeGreaterThan(30);
    expect([...loose(keys)].sort(), "say it by saidOr or isQuiet of blocks/quiet.ts").toEqual(Object.keys(HANDED));
  }, 60_000);

  it("handed on: the function named asks the rule", () => {
    for (const [key, where] of Object.entries(HANDED)) {
      const [file = "", name = ""] = where.split(" ");
      const fn = declared(file, name);
      expect(fn !== undefined && holdsRule(fn), `${key}: ${where}`).toBe(true);
    }
  });

  it("no exception outlives its text", () => {
    expect([...other].filter((k) => !all.includes(k))).toEqual([]);
    const held = new Set(texts(words(BLOCKS)).map(([k]) => k));
    expect(UNSPOKEN.filter((k) => !held.has(k) || all.includes(k))).toEqual([]);
  });

  it("of the words read by a key: the home's tiles, the examples, the block around a position", () => {
    // the answers of the assistant's examples are recorded, or taken from an answer that may say so (`lib/place-asks.ts`), each with its time
    const RECORDED = /^(?:meta|sign|day|connectPage|bizPage|ask)\./u;
    expect(claimsOf(words("i18n/de.json")).filter((k) => !RECORDED.test(k))).toEqual([]);
    // the tiles' "nothing to report" gives way to the note on a missing source (`gapNote`), which each empty tile hands on
    expect(claimsOf(words("home/copy/de.json"))).toEqual(["tiles.tile.emptyNote", "tiles.tile.punctuality.noCities", "tiles.tile.punctuality.noData", "tiles.tile.lifts.asReported", "tiles.station.none", "tiles.jams.none", "tiles.jams.rule", "tiles.jams.notCurrent"]);
    for (const tile of ["reports", "lifts", "punctuality", "station", "jams"]) {
      for (const line of readFileSync(join(SRC, `home/tiles/${tile}.ts`), "utf8").split("\n").filter((l) => /(?:quietTile\(.*"empty"|outcome: "empty")/u.test(l))) expect(line, tile).toContain("gapNote(");
    }
    expect(claimsOf((words("blocks/copy/motorway-around.json") as { langs: { de: Words } }).langs.de)).toEqual(["around.tripNone"]);
    expect(holdsRule(declared("features/motorway/around-block.ts", "tripHtml")!)).toBe(true);
  });

  it("finds a new one, and a reading that does not ask the rule", () => {
    expect(["Zurzeit ist hier keine Sperrung gemeldet.", "Alles ruhig", "Bis {d} nichts gemeldet."].map(claims)).toEqual([true, true, true]);
    expect(["Eine Sperrung. Kein Konto nötig.", "{n} Staus gemeldet"].map(claims)).toEqual([false, false]);
    const read = (code: string): boolean => {
      const host = ts.createCompilerHost({});
      const program = ts.createProgram(["x.ts"], { noLib: true, noResolve: true }, { ...host, getSourceFile: (f) => (f === "x.ts" ? ts.createSourceFile(f, code, ts.ScriptTarget.Latest, true) : undefined) });
      let under = false;
      const visit = (n: ts.Node): void => {
        if (ts.isPropertyAccessExpression(n) && n.name.text === "none") under = underRule(n, program.getTypeChecker());
        ts.forEachChild(n, visit);
      };
      visit(program.getSourceFile("x.ts")!);
      return under;
    };
    expect(["saidOr(l, k, c.none);", "isQuiet(l, k) ? c.none : 1;", "const q = isQuiet(l, k); if (q) say(c.none);", "a && isQuiet(l, k) && c.none;"].map(read)).toEqual([true, true, true, true]);
    expect(["n === 0 ? c.none : 1;", "isQuiet(l, k); say(c.none);", "const q = n === 0; q && c.none;"].map(read)).toEqual([false, false, false]);
  });
});
