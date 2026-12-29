/**
 * The words of the privacy notice by language: a file per section, `privacy/*.json` the German ones, `privacy/<lang>/` the
 * same files in every other language.
 *
 * German is binding. A change of a German file is a change of every translation too: `test/privacy-languages-358.test.ts`
 * holds them all to the same blocks, conditions, slots, links and names of what is stored.
 */
import { isBindingLegal, LIVE_LANGS, type Lang } from "../site/pages.js";
import type { Block } from "./blocks.js";

type PageWords = {
  readonly title: string;
  /** A translation's sentence that names the German text as binding; `{link}` is the link to it, worded as `bindingLink`. */
  readonly binding?: string;
  readonly bindingLink?: string;
  /** Said in the address's place while the operator's address is a placeholder. */
  readonly addressPending: string;
  readonly withdraw: { readonly label: string; readonly done: string; readonly none: string };
};
/** The sections, each with the name of its file. */
const SECTIONS = {
  choices: "choices",
  clarity: "clarity",
  cloudflare: "cloudflare",
  controller: "controller",
  crawlerCheck: "crawler-check",
  errorReports: "error-reports",
  googleAnalytics: "google-analytics",
  hosting: "hosting",
  keptOnDevice: "kept-on-device",
  liveReads: "live-reads",
  mcpLogs: "mcp-logs",
  noTracking: "no-tracking",
  overload: "overload",
  place: "place",
  rights: "rights",
  statusPage: "status-page",
  visitors: "visitors",
  websiteLogs: "website-logs",
} as const;
export type PrivacySection = keyof typeof SECTIONS;
type PrivacyWords = { readonly page: PageWords; readonly sections: Readonly<Record<PrivacySection, readonly Block[]>> };

const FILES = import.meta.glob<unknown>("./privacy/**/*.json", { eager: true, import: "default" });

/** One file of the notice in `lang`; a missing one throws at the start: a legal page is never served with a gap. */
function fileOf(lang: Lang, name: string): unknown {
  const path = `./privacy/${isBindingLegal(lang) ? "" : `${lang}/`}${name}.json`;
  const words = FILES[path];
  if (words === undefined) throw new Error(`legal text: no ${path}`);
  return words;
}

const wordsIn = (lang: Lang): PrivacyWords => ({
  page: fileOf(lang, "page") as PageWords,
  sections: Object.fromEntries(Object.entries(SECTIONS).map(([section, file]) => [section, fileOf(lang, file)])) as PrivacyWords["sections"],
});

const WORDS = Object.fromEntries(LIVE_LANGS.map((lang) => [lang, wordsIn(lang)])) as Readonly<Record<Lang, PrivacyWords>>;

/** The notice's words in `lang`. */
export const privacyWords = (lang: Lang): PrivacyWords => WORDS[lang];
