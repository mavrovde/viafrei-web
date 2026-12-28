/** The recorded answers of the cards about a place to charge; how each was read stands in `../live-examples.ts`. */
import type { LiveExample } from "./types.js";

export const CHARGING_CARDS: readonly LiveExample[] = [
  {
    key: "enbw",
    domain: "charging",
    added: "v1.8.10",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.enbw.q",
    // find_charging_station {place: "Schumanstraße 4, Würselen", limit: 3}, re-asked 2026-12-28 02:16: "Schumanstraße 4, 52146 Würselen (ENBW) — 0,1 km, CCS2/Typ 2, bis 300 kW, ab 0,571 €/kWh zzgl. USt …, 5 frei, Status von 27.12. 01:00 — möglicherweise veraltet". Reworded: the price is net and a lowest one ("ab"), and the last status is more than a day old, so too old to say "frei".
    credits: ["mobilithek_afir_enbw_dyn", "mobilithek_afir_enbw_stat", "bnetza_lsr", "osm"],
    names: { brand: "EnBW", address: "Schumanstraße 4, Würselen", site: "EnBW" },
    values: { kw: "300", euro: "0", cent: "571", t: "27.12., 01:00", asOf: "28.12.2026, 02:16" },
  },
  {
    key: "ecomove",
    domain: "charging",
    added: "v1.8.10",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.ecomove.q",
    // find_charging_station {place: "Schiffbeker Weg 299, Hamburg", limit: 2}, re-asked 2026-12-28 02:16: "Schiffbeker Weg 299, 22043 Hamburg (JOLT Energy) — 20 m, CCS2, bis 350 kW, 0,70 €/kWh zzgl. USt …, 1 frei, 1 belegt, Status von 22.12. 22:55 — möglicherweise veraltet". Reworded: the price is net.
    credits: ["mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "osm"],
    names: { site: "JOLT Energy", address: "Schiffbeker Weg 299, Hamburg" },
    values: { kw: "350", euro: "0", cent: "70", t: "22.12.", asOf: "28.12.2026, 02:16" },
  },
  {
    key: "ocpdb",
    domain: "charging",
    added: "v1.8.12",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.ocpdb.q",
    // find_charging_station {place: "Ottostraße 7, 50823 Köln", limit: 1}, re-asked 2026-12-28 02:17: "[LIS-K] Ottostraße 7, 50823 Köln (TankE GmbH) — 0,1 km, CCS2/Typ 2, bis 50 kW, ab 0,49 €/kWh (Steuer nicht angegeben), 2 von 2 frei (Stand 02:17)". Reworded: the answer names no tax, so no longer "netto".
    credits: ["mobilithek_afir_chargecloud_stat", "ocpdb_chargecloud", "osm"],
    names: { address: "Ottostraße 7, 50823 Köln" },
    values: { free: "2", total: "2", kw: "50", euro: "0", cent: "49", asOf: "28.12.2026, 02:17" },
  },
  {
    key: "lsr",
    domain: "charging",
    added: "v1.8.12",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.lsr.q",
    // find_charging_station {place: "Jahnstraße 48, Meschede", limit: 1}, asked 2026-12-28 02:30: "Jahnstraße 48, 59872 Meschede (Allego) — 17 m, CCS2/CHAdeMO/Typ 2, bis 50 kW, keine Statusdaten, laut Ladesäulenregister"; "Stand des Ladesäulenregisters: 08.12.2026". Another address: Friedrich-Ebert-Straße 51, Leipzig answers with live data now.
    credits: ["bnetza_lsr", "osm"],
    names: { address: "Jahnstraße 48, Meschede" },
    values: { m: "17", kw: "50", register: "08.12.2026", asOf: "28.12.2026, 02:30" },
  },
  {
    key: "charger",
    domain: "charging",
    added: "v1.8.1",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.charger.q",
    // find_charging_station {place: "Martin-Luther-Platz 26, Düsseldorf", limit: 2}, re-asked 2026-12-28 02:17: "2. Parkhaus Schadow Arkaden, Martin-Luther-Platz 26 (Ladenetz) — 5 frei, 6 belegt, Status von 27.12. 21:25 (vor 4 h 52 min) — möglicherweise veraltet".
    credits: ["mobilithek_afir_eclearing_dyn", "mobilithek_afir_eclearing_stat", "bnetza_lsr", "osm"],
    names: { address: "Martin-Luther-Platz 26, Düsseldorf", site: "Parkhaus Schadow Arkaden" },
    values: { free: "5", busy: "6", t: "27.12., 21:25", asOf: "28.12.2026, 02:17" },
  },
];
