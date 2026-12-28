/** The sentence of a page whose object its source reports no longer: since which Berlin day, and that the last known facts are shown. */
import { t } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { berlinDayOf, calendarDay } from "./dates.js";

export const notReportedText = (lang: Lang, lastReportedAt: string): string => t(lang, "notReported", { date: calendarDay(berlinDayOf(new Date(lastReportedAt)), lang) });
