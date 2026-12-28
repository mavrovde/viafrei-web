/** What the privacy notice and its record say of a busy server, held against what the site does. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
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

  it("names the one cookie of the site that is left", () => {
    expect(de).toContain("Diese Seite setzt selbst kein Cookie außer dem unter „Sprachauswahl“ beschriebenen, das nur Ihre selbst gewählte Sprache enthält,");
    expect(en).toContain("sets no cookie other than the one described under “Language choice”, which contains only the language you chose yourself,");
  });

  it("says that verified crawlers are told by their address, which the application does not check, keep or log itself", () => {
    expect(de).toContain("sie fragt selbst keinen Namensdienst ab, ruft keine Adressbereiche ab und hält kein Prüfergebnis");
    expect(de).toContain("Die Website-Anwendung speichert und protokolliert das Ergebnis nicht; der Webserver hält es nur in den abgeleiteten Angaben seines Zugriffsprotokolls fest (oben unter „Website viafrei.de“, Löschung nach sieben Tagen).");
  });

  it("says what the line of a page not started holds, as the code writes it", () => {
    expect(de).toContain("die Vorlage der Seitenadresse (etwa die einer Ortsseite, ohne den Ort), die gemessene Wartezeit und die Zeit, nach der ein neuer Abruf sinnvoll ist – ohne IP-Adresse und ohne Browserkennung.");
    expect(read("src/middleware.ts")).toContain('{ kind: "page_busy", key: routeTemplate(route), ...busy }');
    expect(read("PRIVACY-overload.md")).toContain("`page_busy`, level 40");
  });

  it("is true of the code: nothing there reads an address, a cookie or a key, or writes a log", () => {
    const dir = join(WEB, "src/overload");
    expect(readdirSync(dir).sort()).toEqual(["busy.ts", "crawler-claims.ts", "index.ts", "pressure.ts", "verified-class.ts"]);
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/clientIp|x-forwarded-for|cookie|createHmac|logLine|console\./iu);
    for (const f of readdirSync(join(WEB, "src"), { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith(".ts"))) expect(read(join("src", f)), f).not.toMatch(/vf_pass|WEB_PASS_KEY|over_share|status: 429/u);
  });
});
