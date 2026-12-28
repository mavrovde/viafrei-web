/**
 * The Datenschutz section "Ihr Ort auf der Startseite" (#564 § 6) pinned to
 * the code that makes each sentence true: the three storage keys to the
 * island, the objection signals to the server rung, the body-not-URL claim to
 * the island's requests, DB-IP's line and licence, and the "your place stays
 * with you" line in all seven languages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { all, text as nodeText } from "@viafrei/design/testing";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { appFacts, appSource } from "./app-source.js";
import { cellKey } from "../src/location/ladder.js";
import { judge } from "../src/location/island/fix.js";
import { aged } from "../src/location/island/kept.js";
import { rungOf } from "../src/location/island/state.js";
import { ISLAND_SOURCE } from "./script-source.js";
import { PRIVACY } from "./privacy-notice.js";

const REPO = new URL("../../../", import.meta.url);
const read = (rel: string): string => appSource(rel) ?? readFileSync(new URL(rel, REPO), "utf8");
const flat = (s: string): string => s.replace(/<[^>]+>/gu, "").replace(/\s+/gu, " ");
const src = PRIVACY;
const sec = flat(src.slice(src.indexOf('<h3 id="ort">'), src.indexOf("<h2>6. Kontaktaufnahme per E-Mail</h2>")));
const island = ISLAND_SOURCE;

describe("the privacy notice on the place (#564)", () => {
  it("is there, before section 6", () => {
    expect(src.indexOf('<h3 id="ort">')).toBeGreaterThan(0);
    expect(sec).toContain("Ihr Ort bleibt bei Ihnen.");
  });

  it("names exactly the keys the island stores, and the leftover it deletes", () => {
    for (const k of ["viafrei.place", "viafrei.place.recent", "viafrei.place.asked"]) {
      expect(sec).toContain(k);
      expect(island).toContain(`"${k}"`);
    }
    expect([...island.matchAll(/const [A-Z]+ = "(viafrei\.[a-z.]+)"/g)].map((m) => m[1]).sort()).toEqual(["viafrei.place", "viafrei.place.asked", "viafrei.place.recent"]);
    // v2.0.10: "asked" is only ever deleted, never written
    expect([...island.matchAll(/^.*\bASKED\b.*$/gm)].map((m) => m[0].trim())).toEqual(['const ASKED = "viafrei.place.asked";', "if (read(w, ASKED) !== null) write(w, ASKED);"]);
    expect(island).toContain("if (value === undefined) w.localStorage.removeItem(key);");
  });

  it("says the area travels in the body — and the island's three requests are POSTs with a JSON body (#1171: the object lookup the third)", () => {
    expect(sec).toContain("Das Gebiet steht im Inhalt der Anfrage und nicht in deren Adresse");
    // one function asks, always by POST with a JSON body; the three requests go through it and nothing else asks
    expect(island).toContain('i.w_.fetch(route, { method: "POST", headers: { accept: "text/html", "content-type": "application/json" }, body, credentials: "omit" });');
    expect((island.match(/\bfetch\(/g) ?? []).length).toBe(1);
    expect((island.match(/\bpost\(i, /g) ?? []).length).toBe(3);
  });

  describe("#1171: the one lookup with the precise position, said as the code does it", () => {
    const spot = read("packages/web/src/lib/spot.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    // what the route's code does NOT do, recorded from its compiled module with comments removed (fixtures/app-facts.json, #53)
    const routeAbsent = appFacts("packages/digest/src/server/spot-route.ts")?.absent ?? [];
    const rule = read("packages/digest/src/analysis/spot.ts");

    it("the cards still get the ~500 m area alone", () => {
      expect(sec).toContain("auf ein Gebiet von etwa 500 Metern; um die passenden Karten zu laden, wird an unseren Server nur ein solches gerundetes Gebiet übertragen.");
      // the cards' requests carry the cell key, never a coordinate
      expect(island).toMatch(/JSON\.stringify\(\{\s+at: a\.at_,\s+g: a\.signed_,\s+lang,\s+how: a\.how_,/);
    });

    it("only after the click, only for a fix of at most 150 m — the island's bound and the digest's", () => {
      expect(sec).toContain("Eine Ausnahme gibt es, und nur unmittelbar nach Ihrem Klick auf „Meinen Standort verwenden“: Gibt Ihr Browser Ihren Standort auf höchstens 150 Meter genau an, sendet die Seite einmal die genaue Position mit dieser Genauigkeitsangabe im Inhalt der Anfrage, nicht in deren Adresse, an unseren Server");
      expect(island).toContain("const SPOT_ACC = 150;");
      expect(island).toContain("isExact = (f: Fix): boolean => f.acc <= SPOT_ACC;");
      expect(island).toContain("isExact(f) && c.spot !== false ? loadFound(i, r, f) : loadCell(");
      expect(rule).toContain("export const SPOT_MAX_ACC = Math.max(");
      // in the body: the one fetch with the position is a POST whose body carries it
      expect(island).toContain('post(i, "/fragment/spot", JSON.stringify({ lat: f.lat, lon: f.lon, acc: f.acc, lang: i.cfg_.lang }))');
      expect(spot).toContain('body: JSON.stringify({ lat, lon, acc, lang: apiLangOf(lang) })');
    });

    it("names the four kinds of object — exactly the kinds the lookup can open", () => {
      expect(sec).toContain("ob Sie an einem Bahnhof, einer Tankstelle oder einer Ladestation stehen, die auf dieser Website eine eigene Seite hat, oder an einer Tank- und Rastanlage oder einem Rastplatz an der Autobahn");
      expect(island).toContain("(?:station|fuel|charging|autobahn)");
      expect(spot).toContain("(?:station|fuel|charging|autobahn)");
      // the pinned digest's compiled rule: its kinds, in their order (the type `SpotKind` is compiled away)
      expect(rule).toContain('export const SPOT_ORDER = ["fuel", "station", "charging", "rest"];');
    });

    it("#1171 C4 (a): a Tank- und Rastanlage AND a Rastplatz (LCL P3.3 and P3.4) open the motorway's page — the code matches both and has no page of a rest area", () => {
      expect(sec).toContain("trifft das zu, öffnet die Seite die Seite dieser Stelle, bei einer Rastanlage die Seite der Autobahn, sonst zeigt sie wie sonst die Karten des gerundeten Gebiets.");
      expect(rule).toContain("export const SPOT_REST_STCD = [3, 4];");
      expect(read("packages/digest/src/server/spot-service.ts")).toContain('{ kind: "rest", href: motorwayPath(lang, r.road),');
    });

    it("#1171 C4 (b): the request itself is not in the access log of Punkt 3 — the page says so", () => {
      expect(sec).toContain("sie wird bei uns weder gespeichert noch protokolliert, die Anfrage selbst erscheint nicht im Zugriffsprotokoll nach Punkt 3, und auch auf Ihrem Gerät wird sie nicht gespeichert");
    });
    // cross-repo(ops): the edge's configuration is the private ops repository's
    it.skip("#1171 C4 (b): nginx's /fragment/spot is access_log off in both server blocks", () => {});

    it("used for this lookup only, stored and logged nowhere, on the device neither — the cell is what is remembered", () => {
      expect(sec).toContain("Die genaue Position wird nur für diese eine Suche verwendet und danach verworfen; sie wird bei uns weder gespeichert noch protokolliert, die Anfrage selbst erscheint nicht im Zugriffsprotokoll nach Punkt 3, und auch auf Ihrem Gerät wird sie nicht gespeichert – gemerkt wird, wie bei jedem Klick auf „Meinen Standort verwenden“, nur das gerundete Gebiet, hier mit dem Namen der gefundenen Stelle.");
      // the island remembers the cell key, never lat/lon
      expect(island).toContain('remember(i, at, s.name_, "browser");');
      expect(island).toContain("const at = cellKey(f.lat, f.lon);");
      // the shell and the digest log by path or route template only, never the body (spot-route.test.ts, both packages, asserts the lines)
      expect(spot).not.toMatch(/logLine\(|console\./);
      expect((spot.match(/logFragmentFailure\(url,/g) ?? []).length).toBe(3);
      expect(routeAbsent).toContain(String.raw`\blog\.|console\.|express\.json`);
      expect(routeAbsent).toContain(String.raw`insert into|writeFile|appendFile|cache\.set|\.set\(`);
      expect(spot).not.toMatch(/insert into|writeFile|appendFile|cache\.set|\.set\(/);
    });
  });

  it("says a GPC or DNT signal stops the IP lookup — and the server rung checks both", () => {
    expect(sec).toContain("unterbleibt die Ortsbestimmung aus der IP-Adresse ganz");
    const server = read("packages/web/src/location/server.ts");
    expect(server).toContain('headers.get("sec-gpc") === "1"');
    expect(server).toContain('headers.get("dnt") === "1"');
  });

  describe("#1171 C5: the sheet beside the button says the exception, in every language, right after the 500 m sentence", () => {
    /** The 500 m sentence's end in each catalogue: the sentence after it begins with these words (the "likewise" sentence). */
    const NEXT: Record<(typeof LIVE_LANGS)[number], string> = {
      bg: "По същия начин той държи ", cs: "Stejně tak drží v paměti ", da: "På samme måde holder den ", de: "Ebenso hält er den Namen ", el: "Με τον ίδιο τρόπο κρατά ",
      en: "It keeps the name of a st", es: "Del mismo modo conserva ", fr: "Il garde de la même façon", hr: "Na isti način najviše sat", hu: "Az itt kiválasztott állom",
      it: "Allo stesso modo tiene in", lt: "Taip pat ne ilgiau kaip v", lv: "Tāpat ne ilgāk kā stundu ", nl: "Net zo houdt hij de naam ", pl: "Tak samo trzyma w pamięci",
      pt: "Da mesma forma, mantém em", ro: "La fel, păstrează în memo", ru: "Так же не более часа он д", sk: "Rovnako drží v pamäti naj", sr: "На исти начин највише сат",
      tr: "Burada seçilen bir istasy", uk: "Так само не довше години ",
    };

    it("de and en carry the steward's sentence verbatim, directly after the 500 m sentence", () => {
      expect(t("de", "place.privacy.body")).toContain(
        "und speichert ihn nicht. Nur direkt nach diesem Klick und wenn Ihr Browser den Standort auf höchstens 150 m genau angibt, sendet die Seite die genaue Position einmal an unseren Server, um zu prüfen, ob Sie an einem Bahnhof, einer Tankstelle, einer Ladestation oder einer Raststätte stehen; dort wird sie weder gespeichert noch protokolliert. Ebenso hält er",
      );
      expect(t("en", "place.privacy.body")).toContain(
        "and does not store it. Only right after that click, and only if your browser gives your location to within 150 m, the page sends the exact position once to our server to check whether you are at a station, a fuel station, a charging site or a motorway rest area; it is neither stored nor logged there. It keeps the name",
      );
    });

    it("every live language: one sentence naming 150 m, after the 500 m and immediately before the sentence that followed it", () => {
      expect(Object.keys(NEXT).sort()).toEqual([...LIVE_LANGS].sort());
      for (const l of LIVE_LANGS) {
        const body = t(l, "place.privacy.body");
        const at500 = body.indexOf("500");
        const at150 = body.indexOf("150");
        const next = body.indexOf(NEXT[l]);
        expect(at500, l).toBeGreaterThan(-1);
        expect(body.split("150").length - 1, l).toBe(1);
        expect(at150, l).toBeGreaterThan(at500);
        expect(next, l).toBeGreaterThan(at150);
        // the exception is one whole sentence between the two: it starts after a full stop and ends right before NEXT
        const between = body.slice(0, next);
        const start = between.lastIndexOf(". ", at150);
        expect(start, l).toBeGreaterThan(at500);
        expect(between.endsWith(". "), l).toBe(true);
        expect(between.slice(start + 2, -2).includes(". "), l).toBe(false);
      }
    });
  });

  describe("#1182 (d), steward ruling 2026-11-08 point 2: the notice applies to every page with the place bar, the station index included", () => {
    /** The ruling's clause, and the six other privacy languages saying the same. */
    const CLAUSE: Record<"de" | "en" | "ru" | "bg" | "uk" | "ro" | "tr", string> = {
      de: "Auf der Bahnhofsübersicht dient der so bestimmte Ort nur dazu, die nächstgelegenen Bahnhöfe und Haltestellen zu zeigen.",
      en: "On the station index, the place found this way is used only to show the nearest stations and stops.",
      ru: "В обзоре вокзалов определённое так место служит только для того, чтобы показать ближайшие вокзалы и остановки.",
      bg: "В прегледа на гарите така определеното място служи само за показване на най-близките гари и спирки.",
      uk: "В огляді вокзалів визначене так місце слугує лише для того, щоб показати найближчі вокзали й зупинки.",
      ro: "În prezentarea gărilor, locul stabilit astfel servește doar pentru a afișa cele mai apropiate gări și stații.",
      tr: "İstasyon listesinde bu şekilde belirlenen yer yalnızca en yakın istasyonları ve durakları göstermek için kullanılır.",
    };
    const EVERY: Record<keyof typeof CLAUSE, string> = {
      de: "Das gilt auf jeder Seite mit der Ortsleiste, auch auf der Bahnhofsübersicht.",
      en: "This applies on every page with the place bar, including the station index.",
      ru: "Это действует на каждой странице со строкой места, в том числе в обзоре вокзалов.",
      bg: "Това важи за всяка страница с лентата с място, включително прегледа на гарите.",
      uk: "Це діє на кожній сторінці з рядком місця, зокрема в огляді вокзалів.",
      ro: "Acest lucru se aplică pe fiecare pagină cu bara de loc, inclusiv în prezentarea gărilor.",
      tr: "Bu, yer çubuğu olan her sayfada, istasyon listesinde de geçerlidir.",
    };
    /** The kept sentences, word for word: the ~500 m rounding on the device, the IP address in memory only, DNT/GPC. */
    /** The kept sentences of the German notice, word for word: the ~500 m rounding on the device, the IP address in memory only. */
    const KEPT_DE = ["Ihr Standort wird auf Ihrem Gerät auf ein Gebiet von etwa 500 m gerundet", "Ihre IP-Adresse dient nur der ungefähren Ortsbestimmung im Arbeitsspeicher und wird dafür nicht gespeichert."];

    it("the place bar's notice carries both sentences in all seven privacy languages, after the kept ones", () => {
      for (const l of Object.keys(CLAUSE) as (keyof typeof CLAUSE)[]) {
        const body = t(l, "place.privacy.body");
        expect(body, l).toContain(CLAUSE[l]);
        expect(body, l).toContain(EVERY[l]);
        expect(body.indexOf(EVERY[l]), l).toBeLessThan(body.indexOf(CLAUSE[l]));
        expect(body.indexOf("500"), l).toBeLessThan(body.indexOf(EVERY[l]));
      }
      for (const k of KEPT_DE) expect(t("de", "place.privacy.body")).toContain(k);
    });

    it("every live language names the station index once in the notice (machine-translated like the rest)", () => {
      for (const l of LIVE_LANGS) {
        const body = t(l, "place.privacy.body");
        expect(body.split("150").length - 1, l).toBe(1);
        expect(body.trim().endsWith("."), l).toBe(true);
      }
      for (const l of LIVE_LANGS.filter((x) => !(x in CLAUSE))) expect(t(l, "place.privacy.body"), l).not.toBe(t("de", "place.privacy.body"));
    });

    it("the Datenschutz section says it applies to every page with the place bar, adds the clause, and keeps the three sentences word for word", () => {
      const p = flat(src.slice(src.indexOf('<p id="ort-bahnhoefe">'), src.indexOf("</p>", src.indexOf('<p id="ort-bahnhoefe">'))));
      expect(src.indexOf('<p id="ort-bahnhoefe">')).toBeGreaterThan(src.indexOf('<p id="ort-gewaehlt">'));
      expect(p).toContain("gilt nicht nur für die Startseite, sondern für jede Seite mit der Ortsleiste, auch für die Bahnhofsübersicht");
      expect(p).toContain(CLAUSE.de);
      expect(p).toContain("die oben beschriebene Ausnahme nach einem Klick auf „Meinen Standort verwenden“ gilt dort nicht".replace(/^d/u, "D"));
      // the kept sentences, unchanged in the section
      expect(sec).toContain("Die Seite rundet die Position noch auf Ihrem Gerät auf ein Gebiet von etwa 500 Metern; um die passenden Karten zu laden, wird an unseren Server nur ein solches gerundetes Gebiet übertragen.");
      expect(sec).toContain("Die IP-Adresse wird dafür nur im Arbeitsspeicher verwendet und für diesen Zweck weder gespeichert noch protokolliert noch weitergegeben");
      expect(sec).toContain("Sendet Ihr Browser das Signal „Global Privacy Control“ (Sec-GPC: 1) oder „Do Not Track“ (DNT: 1), unterbleibt die Ortsbestimmung aus der IP-Adresse ganz.");
    });
  });

  it("credits DB-IP with its prescribed words and CC BY 4.0, on the page and beside the lookup", () => {
    for (const where of [sec, flat(read("packages/web/src/components/PlaceBlock.astro"))]) {
      expect(where).toContain("IP Geolocation by DB-IP");
      expect(where).toContain("CC BY 4.0");
    }
    expect(src).toContain('href="https://db-ip.com"');
  });

  it("the sheet says, before the choice, what the browser remembers and when — in every language (v2.0.10)", () => {
    expect(t("de", "place.privacy.body")).toContain("Ihr Browser merkt sich einen Ort auf diesem Gerät nur, wenn Sie ihn in der Ortsleiste wählen");
    expect(t("de", "place.privacy.body")).toContain("Nach Ihrem Standort fragt die Seite nur, wenn Sie „Meinen Standort verwenden“ wählen");
    expect(t("de", "place.privacy.body")).toContain("haben Sie ihn in Ihrem Browser bereits dauerhaft freigegeben, liest diese Seite ihn ohne Frage und speichert nichts");
    expect(t("de", "place.privacy.body")).toContain("den Straßen- oder Ortsnamen dazu leitet unser Server aus diesem Gebiet ab; er hält ihn je Gebiet höchstens eine Stunde im Arbeitsspeicher, ohne Bezug zu Ihnen, und speichert ihn nicht.");
    // the review of v2.0.10: a picked station, place or address is held the same hour (place-service.ts label cache)
    expect(t("de", "place.privacy.body")).toContain("Ebenso hält er den Namen eines hier gewählten Bahnhofs, Orts oder einer Adresse höchstens eine Stunde im Arbeitsspeicher.");
    expect(t("en", "place.privacy.body")).toContain("It keeps the name of a station, place or address chosen here in memory for at most an hour in the same way.");
    expect(t("de", "place.privacy.body")).not.toContain("ohne ihn Ihnen zuzuordnen oder zu speichern");
    // G5.11 (#890): the sheet is shown on the motorway pages too, so the notice names "this page", never the home alone.
    const home: Record<string, string> = { de: "Startseite", en: "home page", ru: "главная страница", bg: "началната страница", uk: "головна сторінка", ro: "pagina principală", tr: "ana sayfa" };
    for (const [l, w] of Object.entries(home)) expect(t(l as "de", "place.privacy.body"), l).not.toContain(w);
    expect(t("en", "place.privacy.body")).toContain("it keeps that name in memory for at most an hour per area, without any link to you, and does not store it.");
    expect(t("de", "place.privacy.body")).toContain("solange diese Seite einen gemerkten Ort verwendet, steht das unter der Ortsleiste");
    expect(t("en", "place.privacy.body")).toContain("Your browser remembers a place on this device only when you choose it in the place bar");
    expect(t("en", "place.privacy.body")).toContain("The page asks for your location only when you choose “Use my location”");
    for (const l of LIVE_LANGS) {
      const body = t(l, "place.privacy.body");
      // every language names the bar's own buttons, as that language labels them (#1112: no window any more)
      expect(body, l).toContain(t(l, "place.sheet.useLocation"));
      expect(body, l).toContain(t(l, "place.sheet.forget"));
      expect(body, l).toContain("500");
      expect(body, l).not.toMatch(/: (Er liegt|it lives|оно есть|то е само|воно є|acesta se află|yeriniz yalnızca)/u);
      // the old rule's sentence is gone
      expect(body, l).not.toContain("Was Sie hier wählen, merkt sich nur Ihr Browser");
    }
    expect(read("packages/web/src/components/PlaceBar.astro")).toContain('"place.privacy.body"');
    // #1112: the button the text names is the bar's own
    expect(read("packages/web/src/components/PlaceBar.astro")).toContain('t(lang, "place.sheet.useLocation")');
    expect(PRIVACY).not.toMatch(/Ortsfenster|das Fenster sagt/);
  });

  // #1112, owner sign-off 2026-11-02: the wording changes only "the window" for "the place bar" — same rule, same data,
  // no new storage — in every language. Each language's word for the old window, as the note said it before 2.5.2.
  it("names the place bar, never the old window, in every language (#1112, owner 2026-11-02)", () => {
    const WINDOW: Readonly<Record<string, RegExp>> = {
      bg: /прозор/u, cs: /okn[eě]/u, da: /vindue/u, de: /Fenster/u, el: /παράθυρ/u, en: /\bwindow\b/u, es: /ventana/u, fr: /fenêtre/u, hr: /prozor/u, hu: /ablak/u, it: /finestra/u,
      lt: /\blang[eą]/u, lv: /\blog[āa]/u, nl: /venster/u, pl: /okn[ioe]/u, pt: /janela/u, ro: /fereastr/u, ru: /окн[еоа]/u, sk: /okn[eoa]/u, sr: /прозор/u, tr: /pencere/u, uk: /вікн/u,
    };
    expect(Object.keys(WINDOW).sort()).toEqual([...LIVE_LANGS].sort());
    for (const l of LIVE_LANGS) expect(t(l, "place.privacy.body"), l).not.toMatch(WINDOW[l]!);
    expect(t("de", "place.privacy.body")).toContain("Ihr Browser merkt sich einen Ort auf diesem Gerät nur, wenn Sie ihn in der Ortsleiste wählen");
    expect(sec).toContain("Ihr Browser merkt sich einen Ort nur, wenn Sie ihn in der Ortsleiste der Seite selbst wählen");
  });

  it("the line under the bar is in every language and names the remembered place, not a German word elsewhere", () => {
    expect(t("de", "place.kept")).toBe("Ihr Browser merkt sich diesen Ort");
    expect(t("en", "place.kept")).toBe("Your browser remembers this place");
    for (const l of LIVE_LANGS.filter((x) => x !== "de")) expect(t(l, "place.kept"), l).not.toMatch(/Browser merkt|Ort\b/u);
    expect(sec).toContain("Solange die Startseite einen so gemerkten Ort verwendet, steht unter der Ortsleiste „Ihr Browser merkt sich diesen Ort“ und daneben „Ort vergessen“, das ihn sofort löscht; dass dieser Hinweis gezeigt wurde, hält die Seite nirgends fest.");
    // #1153: in the header's place row, on every page
    expect(read("packages/web/src/components/PlaceBar.astro")).toContain('id="place-kept" hidden');
    expect(island).toContain('export const onClick = (el: Element | null, f: (e: Event) => void): void => el?.addEventListener("click", f);');
    expect(island).toContain('onClick(byId(i, "place-kept-forget"), () => forgetAll(i));');
  });

  it("says storage arises only from a click in the place bar — and the island writes only in the bar's handlers (v2.0.10)", () => {
    expect(sec).toContain("Ihr Browser merkt sich einen Ort nur, wenn Sie ihn in der Ortsleiste der Seite selbst wählen");
    expect(sec).toContain("Ohne einen solchen Klick schreibt die Seite keinen Ort auf Ihr Gerät.");
    expect(sec).toContain("Ihre selbst getroffene Wahl unter viafrei.place und die zuletzt gewählten Orte unter viafrei.place.recent entstehen erst, wenn Sie in der Ortsleiste selbst einen Ort, „Meinen Standort verwenden“ oder „Ganz Deutschland“ wählen; die Ortsleiste sagt Ihnen vorher, dass Ihr Browser sich diese Wahl merkt. Sie sind unbedingt erforderlich, damit");
    // the island: nine writes of a choice, all through remember() and all behind a click: the pick (on the home, and
    // since #863 on a place page, just before it navigates to the chosen place's page), "use my location", "Ganz
    // Deutschland" and the place radio going back from it (#1113); since #1153 the header's own pick on a page with no
    // cards and a place page's "make this my place" button; since #1158 a recent or popular chip clicked in the bar,
    // just before it opens its own page; since #1171 "use my location" at an object, just before it opens its page
    const callers = [...island.matchAll(/^.*\bremember(?:Germany)?\(i\b.*$/gm)].map((m) => m[0].trim());
    expect(callers).toEqual([
      'remember(i, at, label, "manual", picked);',
      'remember(i, at, label, "manual", picked);',
      'remember(i, at, i.name_ || label, "manual", withPage(i, at, picked));',
      "rememberGermany(i);",
      "else remember(i, b.at, b.label, b.how);",
      'remember(i, at, name, "manual", pickedAs(i, pathNow(i), at));',
      'remember(i, at, name, "manual", picked);',
      'if (here !== null) remember(i, here, i.name_, "browser");',
      'remember(i, at, s.name_, "browser");',
    ]);
    // what a position keeps is kept after a click alone
    expect(island).toContain("if (r.click_) {\n    const here =");
    expect(island).toContain("if (!click_) return void takeSilently(i, r, f);");
    // #1170: the ★ adds one's own area to the recent places alone; else one entry is added by remember()
    expect([...island.matchAll(/\baddRecent\(i, /g)]).toHaveLength(2);
    // one module touches the device's storage, and it writes the choice in three ways: a choice, "forget", the #706 month
    expect(island.match(/localStorage/g)).toHaveLength(3);
    expect(read("packages/web/src/location/island/memory.ts").match(/localStorage/g)).toHaveLength(3);
    expect(sec).toContain("darunter das über „Meinen Standort verwenden“ gefundene Gebiet, wenn Sie es mit „Als meinen Ort merken“ dazunehmen (seine Gebietskennung, nie Ihr Standort selbst)");
    expect(island).not.toMatch(/remember\([^)]*"auto"\)/);
  });

  it("says what a browser-found area does next visit and that blocking the location deletes it (steward L3)", () => {
    expect(sec).toContain("Das über „Meinen Standort verwenden“ gefundene Gebiet verwendet die Startseite beim nächsten Besuch, solange Ihr Browser keinen aktuellen Standort liefert; sperren Sie die Standortfreigabe für diese Seite in Ihrem Browser, löscht die Seite dieses Gebiet beim nächsten Besuch der Startseite, sofern Ihr Browser diese Sperre meldet; sonst löscht es „Ort vergessen“.");
    expect(island).toContain('if (kept?.how === "browser" && allowed === "denied") {');
  });

  it("has no remember box", () => {
    expect(read("packages/web/src/components/PlaceBlock.astro")).not.toContain("place-remember");
    expect(island).not.toContain("place-remember");
    expect(sec).not.toContain("Diesen Ort merken");
    expect(sec).toContain("Einen selbst ausgewählten Ort und die Wahl „Ganz Deutschland“ ersetzt beim nächsten Besuch weder die Ortsbestimmung aus der IP-Adresse noch der Standort Ihres Browsers");
    expect(sec).toContain("damit die Seite die Einstellung, die Sie selbst vorgenommen haben, beim nächsten Besuch beibehält");
    expect(sec).toContain("Ihre Wahl unter viafrei.place bleibt, bis Sie eine andere treffen oder „Ort vergessen“ wählen");
  });

  it("names a storage period for every key it keeps, and says the old entries are deleted (Art. 13(2)(a))", () => {
    expect(sec).not.toContain("kein Ablaufdatum");
    expect(sec).toContain("höchstens aber zwölf Monate ohne Verwendung: Jeder Eintrag trägt den Monat, in dem er zuletzt verwendet wurde (ohne Tag und Uhrzeit), und beginnt die Startseite mit Ihrer Wahl, setzt sie diesen Monat auf den laufenden. Einen Eintrag, der zwölf Monate lang nicht verwendet wurde, löscht die Seite beim nächsten Besuch.");
    // #706: the period is the island's own rule
    const now = 2026 * 12 + 9;
    const entry = { at: "ags:05315000", m: now - 11 };
    expect(aged(entry, now)).toBe(entry);
    expect(aged({ ...entry, m: now - 12 }, now)).toBeUndefined();
    expect(aged({ at: "ags:05315000" }, now)).toEqual({ at: "ags:05315000", m: now });
    expect(sec).toContain("Zwei Einträge, die frühere Versionen der Seite ohne einen solchen Klick angelegt haben — viafrei.place.asked und einen als „automatisch“ vermerkten Eintrag unter viafrei.place —, löscht die Seite beim nächsten Besuch.");
    expect(island).toContain('?.how === "auto") write(w, KEY);');
    // the old § 25 reason for "asked" and the automatic entry are gone with them
    expect(sec).not.toContain("Der Eintrag viafrei.place.asked ist unbedingt erforderlich");
    expect(sec).not.toContain("Einen automatischen Eintrag unter viafrei.place legt die Seite außerdem an");
  });

  it("does not claim a 14-month limit for the GA daily totals of the standard reports (steward 2026-10-12)", () => {
    const all = flat(src);
    expect(all).not.toContain("Bei Google gilt für diese Tagessummen die Aufbewahrungsdauer der Property");
    expect(all).toContain("In den Standardberichten von Google Analytics bleiben diese Tagessummen ohne festes Ende erhalten");
  });

  it("says the page never asks by itself, reads a standing grant without asking and stores nothing, and rounds on the device to about 500 m (v2.0.10)", () => {
    expect(sec).toContain("Die Seite fragt nicht von sich aus nach Ihrem Standort. Erst wenn Sie in der Ortsleiste „Meinen Standort verwenden“ wählen, lässt sie Ihren Browser über dessen Standortfunktion (Geolocation-API) fragen");
    expect(sec).toContain("Haben Sie die Standortfreigabe für diese Seite in Ihrem Browser schon erteilt, verwendet die Startseite den Standort bei jedem Besuch, ohne zu fragen, und speichert dabei nichts auf Ihrem Gerät; ist die Freigabe gesperrt oder noch nicht entschieden, fragt die Seite nicht und verwendet einen gemerkten Ort oder die ungefähre Ortsbestimmung aus der IP-Adresse.");
    expect(sec).toContain("auf ein Gebiet von etwa 500 Metern");
    expect(sec).toContain("Auf Ihrem Gerät wird das Gebiet nur gespeichert, wenn Sie es über „Meinen Standort verwenden“ selbst angefordert haben.");
    expect(sec).not.toContain("Bei Ihrem ersten Besuch der Startseite fragt die Seite einmal");
    // …and the island: the only automatic read is on "granted", and the sheet's button is the only other caller
    expect(rungOf("granted", null)).toBe("fix");
    expect(rungOf("granted", { how: "browser" })).toBe("fix");
    expect(rungOf("granted", { how: "manual" })).toBe("kept");
    for (const state of ["prompt", "denied"]) for (const kept of [null, { how: "browser" }, { how: "manual" }, { how: "germany" }]) expect(rungOf(state, kept)).not.toBe("fix");
    expect([...island.matchAll(/\blocate\(i, (\w+)/g)].map((m) => m[1]).sort()).toEqual(["false", "true"]);
    expect(island).toContain('if (rungOf(allowed, kept) === "fix") locate(i, false);');
    expect((island.match(/getCurrentPosition\(/g) ?? []).length).toBe(1);
  });

  it("says the 400 m rule for a remembered browser area — and the island applies it", () => {
    expect(sec).toContain("Haben Sie ein Gebiet über „Meinen Standort verwenden“ gemerkt (siehe „Gewählt“), kann statt des aktuellen Gebiets dieses gemerkte übertragen werden: wenn Ihr Standort höchstens 400 Meter davon entfernt liegt, wenn Ihr Browser ihn ungenauer als auf 250 Meter angibt oder er höchstens doppelt so weit davon entfernt liegt, wie Ihr Browser ihn ungenau angibt, oder wenn Ihr Browser keinen Standort liefert. Liegt Ihr Standort höchstens 400 Meter vom Gebiet der schon angezeigten Karten entfernt, wird nichts übertragen, außer ein gemerktes Gebiet ersetzt nach dieser Regel diese Karten. Ist kein Gebiet gemerkt und gibt Ihr Browser Ihren Standort ungenauer als auf 2 Kilometer an, wird er nicht verwendet und nichts übertragen.");
    // the numbers the sentence names, as the rule applies them: metres north of the kept area's point
    const at = "pt:50.95,6.915";
    const fix = (north: number, acc: number) => ({ lat: 50.95 + north / 111_320, lon: 6.915, acc });
    const goes = (f: Parameters<typeof judge>[0], shown: string | null, kept: string | null) => judge(f, shown, kept).at_;
    // 400 m is the same place (a millimetre less here: the degrees round), 401 m is not: a precise fix east of the point, where the next cell begins after 263 m
    const east = (m: number) => ({ lat: 50.95, lon: 6.915 + m / (111_320 * Math.cos((50.95 * Math.PI) / 180)), acc: 20 });
    const next = "pt:50.95,6.9225";
    expect([400, 401].map((m) => cellKey(east(m).lat, east(m).lon))).toEqual([next, next]);
    expect([399.999, 401].map((m) => goes(east(m), null, at))).toEqual([at, next]);
    expect(judge(east(399.999), at, null)).toMatchObject({ at_: at, same_: true });
    expect(judge(east(401), at, null)).toEqual({ at_: next, rough_: false });
    expect(goes(fix(1_100, 250), null, at)).toBe("pt:50.96,6.915");
    expect(goes(fix(1_100, 251), null, at)).toBeNull();
    expect(goes(fix(490, 250), null, at)).toBeNull();
    expect(goes(fix(510, 250), null, at)).not.toBeNull();
    // near the cards shown nothing is sent, unless the kept area takes their place
    expect(judge(fix(399, 20), at, null).same_).toBe(true);
    expect(judge(fix(399, 251), at, "pt:52.52,13.4025")).toMatchObject({ at_: null });
    // nothing kept: a fix coarser than 2 km is not used
    expect(goes(fix(5_000, 2_000), null, null)).not.toBeNull();
    expect(goes(fix(5_000, 2_001), null, null)).toBeNull();
    expect(island.slice(island.indexOf("const takeSilently"), island.indexOf("export const locate"))).not.toContain("remember(");
  });

  it("says how the server names a browser area — derived from the rounded cell, never a house number, not kept with you (v2.0.10)", () => {
    expect(sec).toContain("Aus diesem gerundeten Gebiet leitet unser Server den Namen ab, mit dem die Seite die Gegend bezeichnet: einen Bahnhof oder einen benannten Ort nahe der Mitte des Gebiets, sonst die nächste Straße, jeweils mit der Gemeinde, etwa „nahe Dachsweg, Alsdorf“, nie eine Hausnummer.");
    expect(sec).toContain("Diesen Namen hält er je Gebiet höchstens eine Stunde im Arbeitsspeicher, ohne Bezug zu Ihnen, und speichert ihn nicht; ebenso den Namen eines in der Ortsleiste gewählten Bahnhofs, Orts oder einer Adresse.");
    expect(sec).toContain("er hält den Suchtext mit den Vorschlägen dazu höchstens zehn Minuten im Arbeitsspeicher, ohne Bezug zu Ihnen, und speichert ihn nicht.");
    const label = read("packages/digest/src/queries/place-label.ts");
    expect(label).toContain("// A cell: the street only — never the number.");
    const service = read("packages/digest/src/server/place-service.ts");
    // the pinned digest's compiled service (the type argument is compiled away)
    expect(service).toContain("const labelCache = new BoundedCache((deps.resolveCacheSeconds ?? 3_600) * 1000, max, clock);");
  });

  it("says truthfully what the IP rung hands on: a point rounded to about one kilometre, the Gemeinde determined by the card service (review S2)", () => {
    expect(sec).toContain("geht nur der dabei gefundene, auf etwa einen Kilometer gerundete Punkt, und erst dieser Dienst bestimmt daraus die Gemeinde.");
    expect(sec).not.toContain("geht nur die so gefundene Gemeinde");
  });

  it("carries the 'your place stays with you' line in every live language", () => {
    const seen = new Set<string>();
    for (const l of LIVE_LANGS) {
      const line = `${t(l, "place.privacy.title")} ${t(l, "place.privacy.body")}`;
      expect(line.length, l).toBeGreaterThan(80);
      seen.add(line);
    }
    expect(seen.size).toBe(LIVE_LANGS.length);
  });
});

describe("the fuel card's on-demand prices (#564, owner 2026-10-12), pinned to the code", () => {
  const tanken = flat(src.slice(src.indexOf('<p id="ort-tanken">'), src.indexOf("<h2>6. Kontaktaufnahme per E-Mail</h2>")));
  // The main app's 2.6.60: the refresh port these sentences describe (the old MCP server's internal.ts, fuel.ts and
  // fuel-area.ts) left the app, which the pin carries since 2.6.65; the site asks viafrei-api's live source, whose code
  // is pinned there (the next level checks the previous). Here the sentences stay pinned, and so does every half the
  // pinned app still carries.
  const tuning = read("packages/ingest/src/domain/fuel/tuning.ts");
  const refresh = read("packages/web/src/lib/fuel-refresh.ts");

  it("says only station ids reach Tankerkönig for a price ask — and the one request body the shell sends carries the area key alone", () => {
    expect(tanken).toContain("Für die Preisabfrage einzelner Tankstellen übermittelt unser Server an Tankerkönig allein die Kennungen der Tankstellen.");
    expect(tanken).toContain("Ihre IP-Adresse oder eine sonstige Angabe zu Ihrer Person erreicht Tankerkönig in keinem dieser Fälle");
    expect(tanken).not.toContain("nie das Gebiet, der Ort");
    // the area key, and at most the flag that it is answered as its Gemeinde — nothing of the visitor's
    // (#775 W3: or the flag that the point is a motorway page's public anchor)
    // (the old app's 2.6.60: sent to viafrei-api as the live source's subject, beside the source's name and nothing else)
    expect(refresh).toContain("const subject = o.snap === true ? { at, snap: true } : o.anchor === true ? { at, anchor: true } : { at };");
    expect(refresh).toContain("body: JSON.stringify({ source: FUEL_REFRESH_SOURCE, subject }),");
  });

  it("says what the site discovery sends (data-steward ruling 2026-10-12): the Gemeinde centroid and 5 km, under three held stations, once per area in five minutes", () => {
    // the released live ingestor's discovery: fewer than three held within 5 km of the public point and not all fresh; no OpenStreetMap check
    expect(tanken).toContain("Kennen wir im Umkreis von fünf Kilometern um diesen öffentlichen Punkt weniger als drei Tankstellen und sind nicht alle davon aktuell, fragt unser Server stattdessen bei Tankerkönig nach den Tankstellen um den Mittelpunkt der Gemeinde (bei einem Autobahnpunkt: der ihm nächstgelegenen Gemeinde)");
    // steward 2026-10-12, T2 (b): the re-ask age said truthfully — a failed ask or a restart forgets sooner, and what is kept.
    // #712: 30 days by default (`fuel.rediscover_days`), never under one day.
    // the cap is seeded from the run log at start, so a restart does not shorten it; the run log holds the public centre
    expect(tanken).toContain("denselben Mittelpunkt fragt er danach 30 Tage lang nicht erneut ab (nach einer gescheiterten Abfrage auch früher) und vermerkt dafür allein diesen öffentlichen Mittelpunkt in seinem Abrufprotokoll, ohne Bezug zu Ihnen; beim Start liest er diese Vermerke wieder ein, ein Neustart verkürzt die Frist also nicht");
    expect(tanken).not.toContain("höchstens einmal in 24 Stunden");
    expect(tuning).toContain('{ key: "fuel.rediscover_days", field: "rediscoverDays", default: 30, min: 1,');
    expect(tanken).toContain("übermittelt werden dafür allein dieser Mittelpunkt und ein Suchradius von fünf Kilometern");
    expect(tanken).toContain("nie Ihr Standort, das auf etwa 500 Meter gerundete Gebiet oder der aus Ihrer IP-Adresse gefundene Punkt");
    // The page states no hourly number (#703 E8), and since #781 there is none to state: the per-door
    // ceilings are gone and the one limit is the key's one request a minute, which the page names.
    expect(tanken).not.toMatch(/(pro|in der|je) Stunde/);
    // "höchstens einmal in fünf Minuten" for the same area
    // the live-queries section points to the website's own path, the same one the tools take (data-steward ruling 2 of 2026-12-02); the paragraph below pins it
    expect(flat(src)).toContain("Die Tankkarte der Website fragt Tankerkönig auf demselben Weg ab, der unter „Aktuelle Preise für Ihren Ort“ beschrieben ist");
  });

  it("states the guards the MCP port enforces: ten, the 30-minute cache (never under five), once per area in five minutes", () => {
    expect(tanken).toContain("höchstens zehn Tankstellen je Abfrage, nur solche, deren Preis älter als 30 Minuten ist (ein von uns einstellbarer Wert, nie unter fünf Minuten), und für dasselbe Gebiet höchstens einmal in fünf Minuten");
    expect(tuning).toContain("export const FUEL_CACHE_FRESH_S = 1_800;");
    expect(tuning).toContain('{ key: "fuel.cache_fresh_s", field: "cacheFreshS", default: FUEL_CACHE_FRESH_S, min: FUEL_STATION_FLOOR_S,');
    expect(tuning).toContain("export const FUEL_STATION_FLOOR_S = 300;");
    // the queue is the request table of the released stack (live ingestor v0.1.0, database migration 0315): a pending row survives a restart,
    // one waiting over ten minutes is refused; in memory only the public centre and radius of each list request and the ids of failed price requests, five minutes
    expect(tanken).toContain("dieser bestimmt daraus im Arbeitsspeicher die nächstgelegene Gemeinde (auf einer Autobahnseite den festen Punkt des Abschnitts) und legt nur deren Gemeindeschlüssel beziehungsweise die Kennung des Autobahnpunkts als Auftrag in der Datenbank ab, wie oben beschrieben; die Gebietskennung selbst speichert er nicht.");
    expect(tanken).toContain("Der Auftrag wartet in der Datenbank auf seine Reihe und bleibt dort auch bei einem Neustart unseres Servers erhalten; ein Auftrag, der länger als zehn Minuten wartet, wird abgewiesen.");
    expect(tanken).toContain("ein Auftrag enthält nur den Gemeindeschlüssel oder die Kennung des Autobahnpunkts (und die Kennung des Zugangsschlüssels unseres Dienstes, siehe oben), keine Angabe zu Ihnen.");
    expect(tanken).toContain("Im Arbeitsspeicher behält der Dienst, der die Abfragen stellt, außer dem oben genannten Mittelpunkt der Abfrage im Umkreis von 25 Kilometern (bis zu 30 Minuten) nur den öffentlichen Mittelpunkt und den Suchradius jeder gesendeten Gebietsabfrage und die Kennungen der Tankstellen, deren Preisabfrage gescheitert ist, jeweils fünf Minuten lang, um dasselbe Gebiet nicht zweimal abzufragen.");
    expect(tanken).not.toContain("Kennung höchstens fünf Minuten im Arbeitsspeicher");
    // the wide refresh's centre is remembered for the 30-minute window (plugin `st.wide`, filtered by freshness_s 1800); after a restart the stored prices' age (WIDE_DUE) decides
    expect(tanken).toContain("im Arbeitsspeicher, um Abfragen aus diesem Umkreis ohne neue Abfrage zu beantworten, und speichert oder protokolliert ihn nicht; nach einem Neustart, der diesen Speicher leert, entscheidet allein das Alter der gespeicherten Preise, ob eine neue Abfrage nötig ist (jünger als 30 Minuten: keine);");
    expect(tanken).toContain("außer dem oben genannten Mittelpunkt der Abfrage im Umkreis von 25 Kilometern (bis zu 30 Minuten) nur den öffentlichen Mittelpunkt");
    expect(tanken).toContain("Auf einer Autobahnseite fragt unser Server erst, wenn Sie dort die Kraftstoffpreise aufrufen");
    expect(flat(src)).toContain("Diese Abfragen bei Tankerkönig stellt unser Dienst für Kraftstoffpreise — für die Website wie für unsere Werkzeuge (den MCP-Server) — nacheinander über eine Warteschlange");
  });

  it("#775 W13: says the wide refresh — the public point and 25 km, held up to the 30-minute window — pinned to the code", () => {
    const tk = read("packages/ingest/src/clients/tankerkoenig.ts");
    const live = flat(src.slice(src.indexOf('<h3 id="live-abfragen">'), src.indexOf('<p id="ort-tanken">')));
    // the site: the Gemeinde centroid or the motorway anchor (W3), and only that point with 25 km
    expect(tanken).toContain("im Umkreis von 25 Kilometern um den Mittelpunkt der nächstgelegenen Gemeinde (auf einer Autobahnseite um den unten beschriebenen festen Punkt des Abschnitts)");
    expect(tanken).toContain("übermittelt werden dafür allein dieser öffentlich bekannte Punkt und der Suchradius von 25 Kilometern.");
    // the tool: no wide query of its own any more (data-steward ruling 2 of 2026-12-02) — the tools' asks take the website's
    // path, so the 25 km, the public centre and the 30-minute window are said once, in #ort-tanken, and the tools' paragraph points there
    expect(live).not.toContain("auf etwa fünf Kilometer gerundeten Gebiets");
    expect(live).not.toContain("25 Kilometer");
    expect(live).toContain("auf dem unter „Aktuelle Preise für Ihren Ort“ beschriebenen Weg ab: Dort steht, welche Angaben Tankerkönig erreichen (Tankstellen-Kennungen oder der öffentliche Mittelpunkt einer Gemeinde mit dem Suchradius), wie lange sie im Arbeitsspeicher bleiben und wann abgefragt wird.");
    expect(tk).toContain("export const MAX_RADIUS_KM = FUEL_LIST_RADIUS_MAX_KM;");
    expect(tuning).toContain("export const FUEL_LIST_RADIUS_MAX_KM = 25;");
    // held up to the cache window (W5) — the record's own timer is the window
    expect(tanken).toContain("Diesen Punkt behält unser Server danach bis zu 30 Minuten (die Dauer des Preisfensters) im Arbeitsspeicher");
    expect(live).not.toContain("Diesen Mittelpunkt behält er danach bis zu 30 Minuten");
    expect(tuning).toContain("export const FUEL_CACHE_FRESH_S = 1_800;");
    // the narrow path stays, past the day's limit or when switched off (W6, W8, W11)
    expect(tanken).toContain("ist die Tagesgrenze an so abgefragten Tankstellen erreicht oder diese Abfrageart abgeschaltet, fragt er wie zuvor beschrieben nach einzelnen Tankstellen");
    expect(tanken).not.toContain("in keinem der beiden Fälle");
  });

  it("scopes the released fuel behaviour to the website and leaves the MCP tool's sentences as the served MCP does them (ruling 2026-11-18)", () => {
    const live = flat(src.slice(src.indexOf('<h3 id="live-abfragen">'), src.indexOf('<p id="ort-tanken">')));
    // the MCP makes no provider call: its fuel and train asks go to our query service (API), which resolves the position to a
    // Gemeindeschlüssel or Autobahnpunkt and queues it in live.refresh_requests (the live refresher makes the provider call,
    // source fuel-prices-de / train-board-de); the policy text describes that one path for the site and the tools
    // (data-steward ruling 2 of 2026-12-02)
    expect(live).not.toContain("verzeichnet OpenStreetMap");
    expect(live).not.toContain("die Koordinaten dieses Ortes und den Suchradius an Tankerkönig");
    expect(live).toContain("Diese Abfragen bei Tankerkönig stellt unser Dienst für Kraftstoffpreise — für die Website wie für unsere Werkzeuge (den MCP-Server) — nacheinander über eine Warteschlange");
    expect(live).toContain("Ein Neustart unseres Servers leert sie nicht, wartende Aufträge bleiben erhalten.");
    // the request table is the website's; the tools do not write it yet
    // the old app's 2.6.60 (data-steward R5 ruling): the stored order is the tools' as the website's, so the sentence
    // that the tools' asks run without one is gone, and the order names which of our own services placed it
    expect(live).not.toContain("Die Abfragen der Werkzeuge laufen derzeit noch nicht über einen solchen Auftrag.");
    expect(live).toContain("Fragt die Website oder ein KI-Assistent über unseren MCP-Server aktuelle Kraftstoffpreise an, legt unser Abfragedienst dafür in der Datenbank einen Auftrag an. Dieser enthält als Angabe zum Ort allein den achtstelligen amtlichen Gemeindeschlüssel der dem gezeigten oder abgefragten Ort nächstgelegenen Gemeinde oder bei einer Autobahn die Kennung des öffentlichen Autobahnpunkts: nie den Ort selbst, keine Koordinaten, keine IP-Adresse und keinen Bezug zu Ihnen.");
    expect(live).not.toContain("Fragt die Website oder ein Werkzeug");
    expect(live).toContain("Die Tankkarte der Website fragt Tankerkönig auf demselben Weg ab, der unter „Aktuelle Preise für Ihren Ort“ beschrieben ist; bei der Website kommt die Gebietskennung (wie dort beschrieben) vom Webserver, bei den Werkzeugen die Position des Ortes (ohne Rundung) vom MCP-Server; in beiden Fällen bestimmt der Abfragedienst daraus die Gemeinde und legt nur deren Gemeindeschlüssel beziehungsweise die Kennung des Autobahnpunkts als Auftrag ab.");
    expect(live).not.toContain("dieser weicht von dem der Werkzeuge ab");
    expect(live).not.toContain("Dieselbe Preisabfrage");
    expect(live).not.toContain("oder nicht die nächstgelegenen kennen");
  });

  it("no sentence anywhere on the page still describes the old website station search or queue (page-wide)", () => {
    const page = flat(src);
    // the OpenStreetMap trigger was the old in-process MCP's; the served MCP asks our query service, so it is gone from the
    // whole page (data-steward ruling 2 of 2026-12-02)
    expect(page).not.toMatch(/verzeichnet OpenStreetMap/u);
    expect(page).not.toContain("verzeichnet OpenStreetMap um den Mittelpunkt der Gemeinde");
    expect(page).not.toContain("nicht die nächstgelegenen kennen");
    // the website's rounded id and the emptied queue: gone from the whole page — the queue is a database table (data-steward ruling 2026-12-02)
    expect(page).not.toContain("auf etwa fünf Kilometer gerundete Kennung im Arbeitsspeicher, solange die Abfrage in seiner Warteschlange");
    expect(page).not.toContain("leert die Warteschlange");
    expect(page).not.toMatch(/Neustart unseres Servers leert sie(?! nicht)/u);
    expect(page).not.toContain("behält dafür so lange nur den Mittelpunkt der Gemeinde im Arbeitsspeicher");
    expect(page).not.toContain("um den gezeigten Ort weniger als drei Tankstellen");
    expect(page).not.toContain("dieselbe Gemeinde fragt er danach 30 Tage");
    expect(page).not.toContain("nach einer gescheiterten Abfrage oder einem Neustart unseres Servers auch früher) und behält");
    expect(page).not.toContain("Fragt die Website oder ein Werkzeug aktuelle Kraftstoffpreise an");
  });

  it("says the area is not logged, and the site's ask goes to our own service inside our servers (the old app's 2.6.60, data-steward R5 ruling)", () => {
    expect(tanken).toContain("Die Gebietskennung protokolliert keiner dieser Dienste.");
    expect(tanken).toContain("innerhalb unserer Server die Gebietskennung, die die Karten ohnehin lädt");
    expect(tanken).toContain("vom Webserver an unseren eigenen Abfragedienst, an keinen Dritten");
    expect(tanken).not.toContain("speichert oder protokolliert er nicht");
    expect(tanken).not.toContain("vom Webserver an den Dienst, der die Abfrage stellt");
  });

  it("the old app's 2.6.60 (data-steward R5 ruling): says the web server asks our own refresh service and the page service our own MCP server, inside our servers", () => {
    expect(flat(src)).toContain("Dabei fragt der Webserver unseren eigenen Abfragedienst und unser Dienst für die Seiteninhalte unseren eigenen MCP-Server, jeweils innerhalb unserer Server; an Dritte geht dabei nichts.");
  });

  it("says crawlers trigger nothing — and the shell's trigger refuses a crawler", () => {
    expect(tanken).toContain("Für Suchmaschinen und andere automatische Programme wird nichts abgefragt.");
    expect(refresh).toContain("requestAgentClass(req.headers) === null");
    // nor curl, a smoke test or the home's own automatic reload: only a person's navigation or a same-origin fetch
    expect(refresh).toContain('h.get("sec-fetch-mode") !== "navigate" || h.get("sec-fetch-dest") !== "document"');
    expect(refresh).toContain('h.get("sec-fetch-site") === "same-origin" && h.get("sec-fetch-dest") === "empty" && FETCH_MODES.has(h.get("sec-fetch-mode") ?? "");');
    expect(refresh).toContain('if (kind === "fragment") return isScriptFetch(h);');
    expect(refresh).toContain("return !isAutoReload(req.url);");
  });

  it("the live-queries section points to it", () => {
    expect(all(src, "a[href=\"#ort-tanken\"]").map(nodeText)).toContain("Aktuelle Preise für Ihren Ort");
  });
});

describe("the place cards' live answers in the privacy notice (#745, data-steward C7)", () => {
  const chosen = flat(src.slice(src.indexOf('<p id="ort-gewaehlt">'), src.indexOf("</p>", src.indexOf('<p id="ort-gewaehlt">'))));

  it("says what is asked, where, and how long it is held — the steward's sentence, verbatim", () => {
    expect(chosen).toContain(
      "Für die Live-Antworten einer Ortskarte fragt unser Server seine eigenen Werkzeuge nach dem Mittelpunkt der Gemeinde; die Antworten hält er je Gemeinde höchstens 15 Minuten im Arbeitsspeicher, ohne Bezug zu Ihnen, und speichert oder protokolliert sie nicht.",
    );
  });

  it("and the 15 minutes are the digest's own TTL, and its sweep's (the examples engine moved there in the old app's 2.6.60)", () => {
    const engine = read("packages/digest/src/server/site-examples.ts");
    expect(engine).toContain("export const LOCAL_TTL_MS = 15 * 60_000;");
    // An entry is dropped one sweep before it would pass 15 minutes, so none is held longer (site-examples.test.ts pins every phase).
    // the pinned digest's compiled module puts the `break` on a line of its own
    expect(engine).toMatch(/if \(now\(\) - h\.at < LOCAL_TTL_MS - LOCAL_SWEEP_MS\)\s+break;\s+held\.delete\(ags\);/u);
  });
});

describe("data-steward ruling 2026-12-02: one queue, a database table, for the website and the MCP server", () => {
  const page = flat(src);
  it.each([
    "Diese Abfragen bei Tankerkönig stellt unser Dienst für Kraftstoffpreise — für die Website wie für unsere Werkzeuge (den MCP-Server) — nacheinander über eine Warteschlange, grundsätzlich in der Reihenfolge ihres Eingangs und höchstens eine je Minute.",
    "Die Warteschlange ist eine Tabelle in unserer Datenbank, kein Arbeitsspeicher: Ein Neustart unseres Servers leert sie nicht, wartende Aufträge bleiben erhalten.",
    "Nach 30 Minuten zählt eine solche Angabe nicht mehr; sie bleibt im Arbeitsspeicher, bis eine größere Anzahl solcher Orte erreicht ist (dann werden abgelaufene verworfen, höchstens 10 000 Orte) oder ein Neustart sie leert, und wird nicht gespeichert und nicht protokolliert.",
    "Die Position selbst (ohne Rundung) geht dafür an keinen Dritten, sondern nur an unseren eigenen Abfragedienst, der daraus die Gemeinde bestimmt und nur deren Gemeindeschlüssel als Auftrag ablegt, nicht die Position.",
    "Fragt die Website oder ein KI-Assistent über unseren MCP-Server aktuelle Kraftstoffpreise an, legt unser Abfragedienst dafür in der Datenbank einen Auftrag an.",
    "Dieser enthält als Angabe zum Ort allein den achtstelligen amtlichen Gemeindeschlüssel der dem gezeigten oder abgefragten Ort nächstgelegenen Gemeinde oder bei einer Autobahn die Kennung des öffentlichen Autobahnpunkts: nie den Ort selbst, keine Koordinaten, keine IP-Adresse und keinen Bezug zu Ihnen.",
    "Dazu kommen der Zeitpunkt des Auftrags, dessen Ergebnis und die Angabe, welcher unserer eigenen Dienste (die Website oder unser MCP-Server) ihn gestellt hat, sowie die Kennung des Zugangsschlüssels dieses Dienstes mit dem Zeitpunkt seiner Anfrage; dieser Schlüssel gehört unserem eigenen Dienst, nicht Ihnen, und sagt nichts über Sie.",
    "Gleichzeitige Aufträge für dieselbe Gemeinde oder denselben Autobahnpunkt fasst er zu einem zusammen. Diese Aufträge löschen wir 30 Tage nach ihrem Eingang, zusammen mit der Schlüsselkennung und dem Zeitpunkt der Anfrage.",
    "als Auftrag in der Datenbank ab, wie oben beschrieben;",
    "ein Auftrag enthält nur den Gemeindeschlüssel oder die Kennung des Autobahnpunkts (und die Kennung des Zugangsschlüssels unseres Dienstes, siehe oben), keine Angabe zu Ihnen",
    "Der Auftrag wartet in der Datenbank auf seine Reihe und bleibt dort auch bei einem Neustart unseres Servers erhalten;",
  ])("carries, verbatim: %s", (sentence) => {
    expect(page).toContain(sentence);
  });

  it("never again says a restart empties the queue: the queue is a table in the database", () => {
    expect(page).not.toContain("leert die Warteschlange");
    expect(page).not.toMatch(/Neustart unseres Servers leert sie(?! nicht)/u);
    expect(page).not.toContain("— für die Werkzeuge — nacheinander");
    expect(page).not.toContain("wie im Abschnitt über die Werkzeuge beschrieben");
    expect(page).not.toContain("auf etwa fünf Kilometer gerundete Kennung des Gebiets im Arbeitsspeicher");
  });
});

describe("data-steward ruling 2 of 2026-12-02: the MCP server asks our query service, never a provider", () => {
  // the MCP makes no provider call: its fuel and train asks go to our query service (API), which resolves the position to a
  // Gemeindeschlüssel or Autobahnpunkt and queues it in live.refresh_requests (the live refresher makes the provider call,
  // source fuel-prices-de / train-board-de); the policy text describes that one path for the site and the tools
  const page = flat(src);
  it.each([
    "Drei Werkzeuge des MCP-Endpunkts lösen während einer Anfrage eine Abfrage bei einem Datenanbieter aus, statt allein aus unserer Datenbank zu antworten; der MCP-Server ruft den Anbieter dabei nie selbst auf, sondern bittet unseren eigenen Abfragedienst darum.",
    "Kraftstoffpreise (find_cheapest_fuel, find_fuel_station): Fragen Sie nach Kraftstoff an einem bestimmten Ort (bei einer Anschrift deren Koordinate), übergibt unser MCP-Server die Position dieses Ortes an unseren eigenen Abfragedienst und bittet ihn in zwei Fällen um frische Preise: wenn wir für den Ort noch keine Tankstelle halten (nur bei find_cheapest_fuel) und wenn die gehaltenen Preise älter als 30 Minuten sind (bei beiden Werkzeugen).",
    "Der Abfragedienst bestimmt aus der Position im Arbeitsspeicher die nächstgelegene Gemeinde (bei einer Autobahn den öffentlichen Autobahnpunkt) und legt nur deren Gemeindeschlüssel beziehungsweise die Kennung des Autobahnpunkts als Auftrag ab, nicht die Position.",
    "Den Auftrag arbeitet unser Dienst für Kraftstoffpreise bei Tankerkönig (creativecommons.tankerkoenig.de), der Quelle der Preisdaten der Markttransparenzstelle für Kraftstoffe, auf dem unter „Aktuelle Preise für Ihren Ort“ beschriebenen Weg ab: Dort steht, welche Angaben Tankerkönig erreichen (Tankstellen-Kennungen oder der öffentliche Mittelpunkt einer Gemeinde mit dem Suchradius), wie lange sie im Arbeitsspeicher bleiben und wann abgefragt wird.",
    "Nur das Auffrischen bereits gehaltener, veralteter Preise begrenzt unser MCP-Server selbst: Für einen Ort bittet er höchstens einmal in 30 Minuten darum und insgesamt höchstens 20-mal je Minute; dafür hält er im Arbeitsspeicher allein eine auf etwa einen Kilometer gerundete Position (Breiten- und Längengrad auf zwei Nachkommastellen) mit dem Zeitpunkt der letzten Anfrage und eine Liste der Zeitpunkte der Anfragen der letzten Minute, ohne Bezug zum Fragenden und ohne Sitzung.",
    "Fragen nach einem Ort, für den wir noch keine Tankstelle halten, stellt er ohne diese Begrenzung bei jeder Frage; unser Abfragedienst fasst gleichzeitige gleiche Anfragen zu einem Auftrag zusammen und fragt nicht öfter beim Anbieter an, als die Warteschlange es erlaubt.",
    "An Dritte geht aus einem Auftrag nichts; bei Tankerkönig kommen nur die unter „Aktuelle Preise für Ihren Ort“ genannten Angaben an.",
    "Zugabfahrten (get_train_departures): Fragt ein KI-Assistent über unseren MCP-Server Abfahrten eines Bahnhofs ab, legt unser Abfragedienst bei jeder Frage je Bahnhofsteil (je Nummer des Bahnhofs bei der DB, bei großen Bahnhöfen mehrere) einen Auftrag in der Datenbank an oder schließt sich einem gleichen, offenen oder gerade erledigten Auftrag an (nur bei get_train_departures, nicht auf der Website); er enthält allein die siebenstellige Nummer des Bahnhofs, den Zeitpunkt, das Ergebnis, die Angabe, dass der MCP-Server ihn gestellt hat, und die Kennung unseres eigenen Dienstschlüssels mit dem Zeitpunkt der Anfrage, keine Angabe zu Ihnen.",
    "Die Aufträge laufen über dieselbe Warteschlange und dieselbe Tabelle wie die Tankstellen-Aufträge; gleichzeitige Aufträge für denselben Bahnhof fasst der Abfragedienst zusammen, und wir löschen sie wie jene 30 Tage nach ihrem Eingang, mit der Schlüsselkennung und dem Zeitpunkt der Anfrage.",
    "Unser Dienst übermittelt dafür an die DB API Marketplace der Deutschen Bahn (apis.deutschebahn.com) die Nummer des Bahnhofs und die Stunden, deren Abfahrten er braucht (Datum und Stunde); an Dritte geht sonst nichts.",
    "Aufzüge und Fahrtreppen (check_station_facilities): Dieses Werkzeug löst keine Abfrage bei einem Anbieter aus, es antwortet aus den bei uns gespeicherten Angaben.",
    "Die Tankkarte der Website fragt Tankerkönig auf demselben Weg ab, der unter „Aktuelle Preise für Ihren Ort“ beschrieben ist; bei der Website kommt die Gebietskennung (wie dort beschrieben) vom Webserver, bei den Werkzeugen die Position des Ortes (ohne Rundung) vom MCP-Server; in beiden Fällen bestimmt der Abfragedienst daraus die Gemeinde und legt nur deren Gemeindeschlüssel beziehungsweise die Kennung des Autobahnpunkts als Auftrag ab.",
    "Bei den Anbietern kommt jeweils nur an, was den abgefragten Ort betrifft — Tankstellen-Kennungen, der öffentliche Mittelpunkt einer Gemeinde mit dem Suchradius oder eine Bahnhofsnummer mit Datum und Stunde —, niemals der eingegebene Text, die Koordinate Ihres Ortes oder einer Anschrift, Ihre IP-Adresse, eine Sitzungskennung oder eine sonstige Angabe zu Ihrer Person; die Anfrage stellt unser Dienst unter eigener Kennung, mit unserem eigenen Zugangsschlüssel.",
    "Die übermittelten Angaben werden bei uns nicht mit Angaben zum Fragenden verknüpft.",
  ])("carries, verbatim: %s", (sentence) => {
    expect(page).toContain(sentence);
  });

  it.each([
    // the old in-process MCP's area hold and in-memory ids (30 days / ~5 km, 100 m / 24 h)
    "Ein so abgefragtes Gebiet fragt unser Server danach 30 Tage lang nicht erneut ab",
    "nie unter einem Tag; nach einer gescheiterten Abfrage oder einem Neustart unseres Servers auch früher",
    "auf etwa fünf Kilometer gerundete Kennung dieses Ortes",
    "auf etwa 100 Meter gerundete 24 Stunden lang",
    // the tools' own OpenStreetMap check and the coordinates sent to Tankerkönig
    "verzeichnet OpenStreetMap dort nähere Tankstellen",
    "die Koordinaten dieses Ortes und den Suchradius an Tankerkönig",
    "auf etwa fünf Kilometer gerundeten Gebiets",
    "höchstens zehn je Frage",
    // the tools' path is the website's path
    "dieser weicht von dem der Werkzeuge ab",
    // the station-board ask is made on every call, not only when the board is stale
    "Ist die Abfahrtstafel eines Bahnhofs veraltet",
    "Unser Server übermittelt die Nummer des abgefragten Bahnhofs",
    "Dabei geht nichts an Dritte außer der oben genannten Nummer an die DB.",
    // no coordinate reaches a provider
    "erreicht den Anbieter allein deren Koordinate",
    "Übermittelt wird jeweils nur, was den abgefragten Ort betrifft",
    // the budget covers only the refresh of held, stale prices
    "nur dann neu an, wenn er ihn in den letzten 30 Minuten",
    // four tools, the old pointer and the old Rechtsgrundlage wording
    "Vier Werkzeuge des MCP-Endpunkts",
    "bei Tankerkönig kommen nur die weiter oben genannten Angaben an",
    "Die übermittelten Orte und Tankstellen-Kennungen",
    // ruling 3 of 2026-12-02: the tools hand over the position, not an area id
    "nur die Gebietskennung, aus der der Abfragedienst die Gemeinde bestimmt, kommt bei der Website vom Webserver, bei den Werkzeugen vom MCP-Server",
  ])("no longer says: %s", (claim) => {
    expect(page).not.toContain(claim);
  });
});
