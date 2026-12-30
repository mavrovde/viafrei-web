/**
 * The one place a browser spec gets a person's agent by default (`vitest.e2e.config.ts` `setupFiles`).
 *
 * A headless browser names itself an automation client (`HeadlessChrome`), and the place fragments read an unsigned
 * key only for a person's page (`lib/fragment-ask.ts`): a remembered place, a device's position, a picked catalogue
 * key. The specs named in {@link PERSON_SPECS} drive exactly those asks from contexts that name no agent, so their
 * contexts and pages get `PERSON_UA` unless the spec names one itself. Every other spec keeps the headless agent: many
 * of them state what an automation client is shown, and that is their point.
 */
import { basename } from "node:path";
import { expect } from "vitest";
import { chromium, type Browser } from "playwright";
import { PERSON_UA } from "./cards-later.js";

/** The specs whose agent-less contexts stand for a person's browser. */
export const PERSON_SPECS: ReadonlySet<string> = new Set([
  "place-choice.e2e.ts",
  "place-chips-1112.e2e.ts",
  "place-pill-1198.e2e.ts",
  "place-retry-1224.e2e.ts",
  "place-suggest-roads-1137.e2e.ts",
  "header-1153.e2e.ts",
  "header-1158.e2e.ts",
  "header-1201.e2e.ts",
  "outside-1070.e2e.ts",
  "topic-filter-1050.e2e.ts",
  "place-head-1088.e2e.ts",
  "place-late-cards-1166.e2e.ts",
]);

type Options = { readonly userAgent?: string } | undefined;
const asPerson = <T extends Options>(o: T): T => (o?.userAgent === undefined ? ({ ...o, userAgent: PERSON_UA } as T) : o);

if (PERSON_SPECS.has(basename(expect.getState().testPath ?? ""))) {
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...args: Parameters<typeof launch>): Promise<Browser> => {
    const browser = await launch(...args);
    const newContext = browser.newContext.bind(browser);
    const newPage = browser.newPage.bind(browser);
    browser.newContext = (o) => newContext(asPerson(o));
    browser.newPage = (o) => newPage(asPerson(o));
    return browser;
  };
}
