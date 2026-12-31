/**
 * #1188, the shell's half: every object page — a station's, a fuel station's, a charging site's, a motorway exit's —
 * shows the object,
 * then "In der Nähe", through ONE around block (`components/AroundBlock.astro`, the station page's of #1084) over ONE
 * fetch (`lib/object-area.ts` `fetchArea`, the object's around read):
 *  - the fuel and charging pages ask their block in parallel with the page, under the same deadline; a slow or busy
 *    block (#1184's refusal) is its loading state, a page with no block is the page alone, and a slug that cannot be a
 *    page asks nothing;
 *  - one shared component: every object layout renders the block through `AroundBlock`, after its object section, and
 *    none writes a topic bar or a cards slot of its own — a planted layout with its own copy is refused by name;
 *  - the fuel card's rows stay person-gated (#1167): the block carries the deferred frame only, and on a fuel page the
 *    script asks the rows with `not=<slug>`, so the page's own station is not in the card under it.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PLACE_FUEL_PATH, placeFuelQuery, placeFuelScript } from "../src/lib/place-fuel.js";
import { placeFuelRefused } from "../src/blocks/place-fuel.js";
import { placeFuelApiRoute } from "../src/blocks/place-fuel-route.js";
import { placeApi } from "./place-api-fake.js";
import { exampleOf, snapshotOf } from "./api-mock.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const SLUG = "aral-kitzingen-autohof";




/** The layouts of the object pages, and the one block they all render. */
const LAYOUTS = join(SRC, "layouts");
/** The components a layout renders that render the around block: a streamed page's late body (`StationArea`, `MotorwayBody`). */
const lateBodies = (src: string): string[] =>
  [...src.matchAll(/import \w+ from "\.\.\/components\/(\w+\.astro)";/g)]
    .map((m) => readFileSync(join(SRC, "components", m[1] ?? ""), "utf8"))
    .filter((c) => /<AroundBlock\s/.test(c));
/** A layout's template with its late bodies after it, in the order the page writes them. */
const pageSource = (f: string): string => {
  const src = readFileSync(join(LAYOUTS, f), "utf8");
  return [src, ...lateBodies(src)].join("\n");
};
const objectLayouts = (): string[] => readdirSync(LAYOUTS).filter((f) => f.endsWith(".astro") && (readFileSync(join(LAYOUTS, f), "utf8").includes("lib/object-area.js") || lateBodies(readFileSync(join(LAYOUTS, f), "utf8")).length > 0));
/**
 * What makes a layout a COPY of the around block rather than a user of it: the block's own pieces written in place —
 * the topic bar, the cards slot, the block's script — or no `<AroundBlock` at all, or the block before the object.
 */
export function aroundCopies(src: string): string[] {
  const why: string[] = [];
  if (!/import AroundBlock from "\.\.?\/(?:components\/)?AroundBlock\.astro";/.test(src)) why.push("does not import the shared AroundBlock");
  if (!/<AroundBlock\s/.test(src)) why.push("does not render <AroundBlock>");
  for (const [piece, re] of [
    ["the topic bar", /topicBarHtml\(/],
    ["the cards slot", /id="place-slot"/],
    ["the topic script", /topicsScript\(/],
    ["the cards' fragment", /applyTopics\(/],
  ] as const)
    if (re.test(src)) why.push(`writes ${piece} itself`);
  // the object first, the block after it (#1188 AC 1)
  const at = src.indexOf("<AroundBlock");
  const object = Math.max(src.indexOf("<PageHead"), src.indexOf("set:html={lifted.html}"));
  if (at >= 0 && object >= 0 && at < object) why.push("renders the block before the object");
  return why;
}

describe("#1188 AC 3: one shared component", () => {
  it("every object layout renders the block through AroundBlock, after its object, with no copy of its own", () => {
    const layouts = objectLayouts();
    expect(layouts.sort()).toEqual(["EnergyPage.astro", "MotorwayPage.astro", "StationPage.astro"]);
    for (const f of layouts) expect(aroundCopies(pageSource(f)), f).toEqual([]);
    // the block itself is the one place its pieces are written
    const block = readFileSync(join(SRC, "components", "AroundBlock.astro"), "utf8");
    expect(block).toMatch(/topicBarHtml\(/);
    expect(block).toMatch(/id=\{slot\}/);
    expect(block).toMatch(/slot = PLACE_SLOT/);
    expect(block).toMatch(/topicsScript\(lang, slot\)/);
    expect(block).toMatch(/data-vf-around/);
  });


  it("a planted object page with its own copy of the block is refused, and so is one rendering it before the object", () => {
    const own = readFileSync(join(LAYOUTS, "EnergyPage.astro"), "utf8")
      .replace('import AroundBlock from "../components/AroundBlock.astro";', 'import { topicBarHtml } from "../lib/topic-filter.js";')
      .replace(/<AroundBlock [^>]*\/>/, '<div class="placebar"><Fragment set:html={topicBarHtml(lang, [], null, path)} /><div class="place-slot" id="place-slot" set:html={area.html} /></div>');
    expect(aroundCopies(own)).toEqual(["does not import the shared AroundBlock", "does not render <AroundBlock>", "writes the topic bar itself", "writes the cards slot itself"]);
    const src = readFileSync(join(LAYOUTS, "EnergyPage.astro"), "utf8");
    const block = /\s*<AroundBlock [^>]*\/>/.exec(src)![0];
    const early = src.replace(block, "").replace("<PageHead", `${block}\n  <PageHead`);
    expect(aroundCopies(early)).toEqual(["renders the block before the object"]);
  });
});

describe("#1188 AC 2/4: the fuel rows under a fuel page leave its station out, and stay a person's", () => {
  /** The API: Kitzingen's overview, and around it two stations, the page's own one of them. */
  const api = () => {
    const fuel = structuredClone(snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listFuelOptions")!);
    const row = fuel.data[0]!;
    fuel.data = [{ ...row, slug: SLUG }, { ...row, id: "other", slug: "andere-tankstelle-kitzingen-abcdefghij", name: "ANDERE" }];
    return placeApi({ respond: { getPlaceOverview: () => ({ status: 200, body: exampleOf("getPlaceOverview") }), listFuelOptions: () => ({ status: 200, body: fuel }) } });
  };
  const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
  it("`not` is taken by its slug shape only, to a person's read; a crawler's answer reads nothing and carries none", async () => {
    expect(placeFuelQuery(new URL(`https://x${PLACE_FUEL_PATH}?place=kitzingen&lang=de&not=${SLUG}`))?.not).toBe(`&not=${SLUG}`);
    expect(placeFuelQuery(new URL(`https://x${PLACE_FUEL_PATH}?place=kitzingen&lang=de&not=%3Cscript%3E`))?.not).toBe("");
    expect(placeFuelQuery(new URL(`https://x${PLACE_FUEL_PATH}?place=kitzingen&lang=de`))?.not).toBe("");
    const d = api();
    const req = new Request(`https://viafrei.de${PLACE_FUEL_PATH}?place=kitzingen&lang=de&not=${SLUG}`, { headers: PERSON });
    const res = await placeFuelApiRoute(req, d.api);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain(`/de/fuel/${SLUG}"`);
    expect(body).toContain("/de/fuel/andere-tankstelle-kitzingen-abcdefghij");
    // a crawler: the sentence alone, the rows never read
    const c = api();
    const bot = new Request(`https://viafrei.de${PLACE_FUEL_PATH}?place=kitzingen&lang=de&not=${SLUG}`, { headers: { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" } });
    expect(await (await placeFuelApiRoute(bot, c.api)).text()).toBe(placeFuelRefused("de"));
    expect(c.mock.calls).toEqual([]);
  });

  it("the page's script asks with `not` only on a fuel station's own page", () => {
    const js = placeFuelScript();
    expect(js).toContain('if(own)p.set("not",own)');
    // the script's own expression for the page's station, run against the three kinds of page
    const expr = /const own=(\(\(location\.pathname\|\|""\)\.match\([^;]+);/.exec(js)![1]!;
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped expression is the point
    const run = new Function("location", `return ${expr}`) as (l: { readonly pathname: string }) => string;
    const own = (pathname: string): string => run({ pathname });
    expect(own(`/de/fuel/${SLUG}`)).toBe(SLUG);
    expect(own(`/en/fuel/${SLUG}`)).toBe(SLUG);
    expect(own(`/de/charging/${SLUG}`)).toBe("");
    expect(own("/de/station/koeln-hbf")).toBe("");
    expect(own("/de/fuel")).toBe("");
  });
});
