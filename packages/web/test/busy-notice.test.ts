/** What the privacy notice and its record say of a busy server, held against what the site does. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { SETTING_SPECS } from "../src/lib/settings.js";
import { noticeOf, PRIVACY } from "./privacy-notice.js";

const WEB = join(import.meta.dirname, "..");
const read = (rel: string): string => readFileSync(join(WEB, rel), "utf8");
const words = (html: string): string => html.replace(/<[^>]+>/gu, "").replace(/\s+/gu, " ");

describe("the notice on a busy server", () => {
  const de = words(PRIVACY);
  const en = words(noticeOf({ lang: "en", analytics: false }));

  it("stands in section 3, after how long the logs are kept", () => {
    expect(all(PRIVACY, "h3#ueberlastschutz").map(text)).toEqual(["Schutz vor Überlastung"]);
    const at = PRIVACY.indexOf('id="ueberlastschutz"');
    expect(at).toBeGreaterThan(PRIVACY.indexOf('id="speicherdauer-website"'));
    expect(at).toBeLessThan(PRIVACY.indexOf('<h2 id="besucherzaehlung">4.'));
  });

  it("says that the measured state decides, and nothing of the client", () => {
    expect(de).toContain("Darüber entscheidet allein der gemessene Zustand unserer Server; er gilt in diesem Augenblick für alle Abrufe gleich.");
    expect(de).toContain("Wir zählen dafür nicht, wie viele Seiten ein Anschluss abruft, werten Ihre IP-Adresse dafür nicht aus, setzen kein Cookie und speichern nichts auf Ihrem Gerät.");
    expect(en).toContain("Only the measured state of our servers decides this; at that moment it applies to all requests alike.");
    // the check that counted, its cookie and its interim page are gone from every text
    for (const s of [de, en, read("PRIVACY-overload.md")]) expect(s).not.toMatch(/__Host-vf_pass|Zwischenseite|interim page is|Rechenaufgabe|arithmetic task/u);
  });

  it("names the search as the one page everybody gets whole, and what a verified crawler gets", () => {
    expect(de).toContain("Nur die Suchseite zeigen wir in diesem Fall vollständig, Menschen wie Programmen, mit der Meldung, dass die Ergebnisse gerade nicht verfügbar sind; sie ruft sich nicht von selbst erneut auf.");
    expect(en).toContain("Only the search page is shown in full in this case, to people and programs alike, with the message that the results are not available at the moment; it does not request itself again.");
    expect(de).toContain("Können wir eine Seite wegen fehlender Serverleistung nicht beginnen, antworten wir bestätigten Suchmaschinen und KI-Assistenten, soweit vorhanden, mit der Fassung der Seite, die zuletzt für einen solchen Abruf erstellt wurde. Wir erkennen sie nicht allein an ihrer Browserkennung,");
    expect(en).toContain("If we cannot start a page because our servers lack the capacity, we answer verified search engines and AI assistants, where available, with the version of the page last made for such a request. We do not recognise them by their browser identification alone,");
    expect(read("PRIVACY-overload.md").replace(/\s+/gu, " ")).toContain("The search page is the exception: everybody gets it whole, with the message that its results are not available, and it does not reload.");
  });

  it("names the one cookie of the site that is left", () => {
    expect(de).toContain("Diese Seite setzt selbst kein Cookie außer dem unter „Sprachauswahl“ beschriebenen, das nur Ihre selbst gewählte Sprache enthält,");
    expect(en).toContain("sets no cookie other than the one described under “Language choice”, which contains only the language you chose yourself,");
  });

  it("says that a verified crawler is told by its name and its address, which the application does not check or keep itself, and what its log shows of one", () => {
    expect(de).toContain("sie fragt selbst keinen Namensdienst ab, ruft keine Adressbereiche ab und hält kein Prüfergebnis");
    expect(de).toContain("nicht allein an ihrer Browserkennung, sondern erst, wenn auch ihre IP-Adresse bestätigt ist.");
    expect(en).toContain("not recognise them by their browser identification alone, but only once their IP address has been confirmed as well.");
    expect(en).toContain("show that a verified crawler was affected, but not which one, and contain neither IP address nor browser identification; the web server");
    expect(de).toContain("Die Website-Anwendung speichert das Ergebnis nicht. Einzelne ihrer Betriebsmeldungen lassen erkennen, dass ein bestätigter Crawler betroffen war, aber nicht welcher, und enthalten weder IP-Adresse noch Browserkennung; der Webserver hält es nur in den abgeleiteten Angaben seines Zugriffsprotokolls fest (oben unter „Website viafrei.de“, Löschung nach sieben Tagen).");
  });

  it("says what the lines of a page not started hold, as the code writes them", () => {
    expect(de).toContain("die Vorlage der Seitenadresse (etwa die einer Ortsseite, ohne den Ort), die gemessene Wartezeit, die Zeit, nach der ein neuer Abruf sinnvoll ist, den Statuscode, die Bearbeitungsdauer und ob der kurze Hinweis gezeigt wurde – ohne IP-Adresse und ohne Browserkennung.");
    expect(read("src/middleware.ts")).toContain('{ kind: "page_busy", key: routeTemplate(route), ...busy }');
    expect(read("PRIVACY-overload.md")).toContain("`page_busy`, level 40");
  });

  it("says how long the page waits at most, and that the edge's limit per address and the class of a client are apart from it", () => {
    expect(de).toContain("nach kurzer Zeit, in der Regel spätestens nach einer Minute, von selbst erneut aufruft.");
    expect(en).toContain("after a short time, as a rule within a minute.");
    expect(SETTING_SPECS.busyRetryAfterMaxS.def).toBeLessThanOrEqual(60);
    expect(de).toContain("Dafür zählen sie die Anfragen je IP-Adresse kurzzeitig; darüber hinausgehende Anfragen werden abgewiesen.");
    expect(de).toContain("Programme erhalten keine Kraftstoffpreise und statt des Hinweises nur eine leere Antwort.");
    expect(en).toContain("programs receive no fuel prices and, instead of the notice, only an empty response.");
  });

  it("is true of the code: nothing there reads an address, a cookie or a key, or writes a log", () => {
    const dir = join(WEB, "src/overload");
    expect(readdirSync(dir).sort()).toEqual(["busy.ts", "crawler-claims.ts", "index.ts", "pressure.ts", "verified-class.ts"]);
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/clientIp|x-forwarded-for|cookie|createHmac|logLine|console\./iu);
    for (const f of readdirSync(join(WEB, "src"), { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith(".ts"))) expect(read(join("src", f)), f).not.toMatch(/vf_pass|WEB_PASS_KEY|over_share|status: 429/u);
  });
});
