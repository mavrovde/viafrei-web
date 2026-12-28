/**
 * The words of the privacy notice by language: a file per section, `privacy/*.json` the German ones, `privacy/en/` the
 * same files in English. Every other language prints the German text (`i18n/original.ts`).
 *
 * German is binding. A change of a German file is a change of the English one too: `test/privacy-languages-358.test.ts`
 * holds both to the same blocks, conditions, slots, links and names of what is stored, and pins the German text each
 * translation was made from.
 */
import type { Lang } from "../site/pages.js";
import type { Block } from "./blocks.js";
import page from "./privacy/page.json" with { type: "json" };
import choices from "./privacy/choices.json" with { type: "json" };
import clarity from "./privacy/clarity.json" with { type: "json" };
import cloudflare from "./privacy/cloudflare.json" with { type: "json" };
import controller from "./privacy/controller.json" with { type: "json" };
import crawlerCheck from "./privacy/crawler-check.json" with { type: "json" };
import errorReports from "./privacy/error-reports.json" with { type: "json" };
import googleAnalytics from "./privacy/google-analytics.json" with { type: "json" };
import hosting from "./privacy/hosting.json" with { type: "json" };
import keptOnDevice from "./privacy/kept-on-device.json" with { type: "json" };
import liveReads from "./privacy/live-reads.json" with { type: "json" };
import mcpLogs from "./privacy/mcp-logs.json" with { type: "json" };
import noTracking from "./privacy/no-tracking.json" with { type: "json" };
import overload from "./privacy/overload.json" with { type: "json" };
import place from "./privacy/place.json" with { type: "json" };
import rights from "./privacy/rights.json" with { type: "json" };
import statusPage from "./privacy/status-page.json" with { type: "json" };
import visitors from "./privacy/visitors.json" with { type: "json" };
import websiteLogs from "./privacy/website-logs.json" with { type: "json" };
import pageEn from "./privacy/en/page.json" with { type: "json" };
import choicesEn from "./privacy/en/choices.json" with { type: "json" };
import clarityEn from "./privacy/en/clarity.json" with { type: "json" };
import cloudflareEn from "./privacy/en/cloudflare.json" with { type: "json" };
import controllerEn from "./privacy/en/controller.json" with { type: "json" };
import crawlerCheckEn from "./privacy/en/crawler-check.json" with { type: "json" };
import errorReportsEn from "./privacy/en/error-reports.json" with { type: "json" };
import googleAnalyticsEn from "./privacy/en/google-analytics.json" with { type: "json" };
import hostingEn from "./privacy/en/hosting.json" with { type: "json" };
import keptOnDeviceEn from "./privacy/en/kept-on-device.json" with { type: "json" };
import liveReadsEn from "./privacy/en/live-reads.json" with { type: "json" };
import mcpLogsEn from "./privacy/en/mcp-logs.json" with { type: "json" };
import noTrackingEn from "./privacy/en/no-tracking.json" with { type: "json" };
import overloadEn from "./privacy/en/overload.json" with { type: "json" };
import placeEn from "./privacy/en/place.json" with { type: "json" };
import rightsEn from "./privacy/en/rights.json" with { type: "json" };
import statusPageEn from "./privacy/en/status-page.json" with { type: "json" };
import visitorsEn from "./privacy/en/visitors.json" with { type: "json" };
import websiteLogsEn from "./privacy/en/website-logs.json" with { type: "json" };

type PageWords = {
  readonly title: string;
  /** A translation's sentence that names the German text as binding; `{link}` is the link to it, worded as `bindingLink`. */
  readonly binding?: string;
  readonly bindingLink?: string;
  /** Said in the address's place while the operator's address is a placeholder. */
  readonly addressPending: string;
  readonly withdraw: { readonly label: string; readonly done: string; readonly none: string };
};
const de = { choices, clarity, cloudflare, controller, crawlerCheck, errorReports, googleAnalytics, hosting, keptOnDevice, liveReads, mcpLogs, noTracking, overload, place, rights, statusPage, visitors, websiteLogs };
export type PrivacySection = keyof typeof de;
type PrivacyWords = { readonly page: PageWords; readonly sections: Readonly<Record<PrivacySection, readonly Block[]>> };

const WORDS: Partial<Record<Lang, PrivacyWords>> = {
  de: { page, sections: de },
  en: { page: pageEn, sections: { choices: choicesEn, clarity: clarityEn, cloudflare: cloudflareEn, controller: controllerEn, crawlerCheck: crawlerCheckEn, errorReports: errorReportsEn, googleAnalytics: googleAnalyticsEn, hosting: hostingEn, keptOnDevice: keptOnDeviceEn, liveReads: liveReadsEn, mcpLogs: mcpLogsEn, noTracking: noTrackingEn, overload: overloadEn, place: placeEn, rights: rightsEn, statusPage: statusPageEn, visitors: visitorsEn, websiteLogs: websiteLogsEn } },
};

/** The notice's words in `lang`; a language it is not written in throws: a legal page is never served without its text. */
export function privacyWords(lang: Lang): PrivacyWords {
  const words = WORDS[lang];
  if (words === undefined) throw new Error(`legal text: no privacy notice in ${lang}`);
  return words;
}
