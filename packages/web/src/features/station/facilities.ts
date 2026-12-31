/** The card of the facilities DB's register states, its service telephone and its staffed services. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { pagedRows } from "../../lib/card-rows.js";
import { isObj, objs, str, strs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { factsOf as placeFactsOf } from "../facts/facts.js";
import { saidHtml } from "../facts/condition.js";
import { factsHtml, nowHtml, phoneHtml } from "../facts/html.js";
import { askedFoot, footOf, sectionFoot } from "./card-parts.js";
import { factsOf, headerOf, type StationSections } from "./sections.js";

const FLAG_SYM: Readonly<Record<string, string>> = {
  publicFacilities: "🚻", lockerSystem: "🧳", dbLounge: "🛋️", wifi: "📶", travelCentre: "🎫", lostAndFound: "🔎", railwayMission: "🤝",
  travelNecessities: "🛒", parking: "🅿️", bicycleParking: "🚲", taxiRank: "🚕", carRental: "🚗", localPublicTransport: "🚌",
};

type Row = Readonly<Record<string, unknown>>;

/** The register's telephone, how help is ordered, and each staffed service with its hours: what the answer states of them. */
function servicesOf(lang: Lang, facilities: Row, now: Date): readonly string[] {
  const c = BLOCKS_COPY[lang].station.facilities;
  const desks = c.desks as Readonly<Record<string, string>>;
  const line = (label: string, html: string): string => `<li><span class="pcard__stop">${esc(label)}</span>${html}</li>`;
  const sub = (html: string): string => (html === "" ? "" : ` <span class="pcard__sub">${html}</span>`);
  const phone = str(facilities["servicePhone"]);
  const help = str(facilities["mobilityService"]);
  const staffed = objs(facilities["staff"]);
  const isHelp = (s: Row): boolean => s["service"] === "mobility_service";
  const staff = staffed.flatMap((s) => {
    const desk = str(s["service"]);
    if (desk === null || !Object.hasOwn(desks, desk)) return [];
    const point = str(s["meetingPoint"]);
    const said = [help !== null && isHelp(s) ? saidHtml(lang, help) : "", s["onSite"] === true ? esc(c.staff.onSite) : s["onSite"] === false ? esc(c.staff.comes) : "", point === null ? "" : `${esc(c.staff.meeting)}: ${saidHtml(lang, point)}`];
    const f = placeFactsOf(s, now, "hours");
    return [line(desks[desk] ?? "", `${sub(said.filter((t) => t !== "").join(" · "))}${nowHtml(lang, f, now)}${factsHtml(lang, f, now, desks[desk] ?? null)}`)];
  });
  return [...(phone === null ? [] : [line(c.phone, sub(phoneHtml(phone)))]), ...(help === null || staffed.some(isHelp) ? [] : [line(c.desks.mobility_service, sub(saidHtml(lang, help)))]), ...staff];
}

/** The facilities DB's register states (`parking_charging.facilities`), with the stepless access word first; none for a stop it does not hold. */
export function facilitiesHtml(lang: Lang, page: BlockRead, s: StationSections, now: Date): string {
  if (headerOf(s).stationNo === null) return "";
  const c = BLOCKS_COPY[lang].station.facilities;
  const { stepless } = factsOf(lang, s);
  const section = s["parking_charging"]?.["facilities"];
  const stated: Row = isObj(section) ? section : {};
  const flags = c.flags as Readonly<Record<string, string>>;
  const items = [
    ...(stepless === null ? [] : [`<li><span class="stpage__sym" aria-hidden="true">♿</span>${esc(c.stepless[stepless])}</li>`]),
    ...strs(stated["flags"]).filter((f) => Object.hasOwn(flags, f)).map((f) => `<li><span class="stpage__sym" aria-hidden="true">${FLAG_SYM[f] ?? "▪"}</span>${esc(flags[f] ?? f)}</li>`),
  ];
  const absent = objs(stated["facilities"]).flatMap((f) => {
    const name = str(f["facility"]);
    return f["present"] === false && name !== null && Object.hasOwn(flags, name) ? [flags[name] ?? ""] : [];
  });
  const services = servicesOf(lang, stated, now);
  const said =
    (items.length === 0 ? "" : pagedRows(lang, items, '<ul class="stpage__flags">')) +
    (absent.length === 0 ? "" : `<p class="pcard__note">${esc(fill(c.absent, { list: absent.join(", ") }))}</p>`) +
    (services.length === 0 ? "" : pagedRows(lang, services, '<ul class="pcard__list">'));
  const body = said === "" ? `<p class="stpage__lead">${esc(c.none)}</p>` : said;
  const foot = sectionFoot(lang, page, s["header"], said === "" ? askedFoot : footOf);
  return `<section class="pcard stpage__card" id="station-facilities" aria-labelledby="station-facilities-h"><h2 class="pcard__title" id="station-facilities-h">${esc(c.title)}</h2>${body}${foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`}</section>`;
}
