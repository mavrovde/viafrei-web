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
    // find_charging_station {place: "Schumanstraße 4, Würselen", limit: 3}, re-asked 2026-12-14 11:43: "Schumanstraße 4, 52146 Würselen (ENBW) — 67 m, bis 300 kW, 0,70 €/kWh", no status. Reworded: no status at all now, so "unbekannt". The EnBW availability line stays credited: the same answer (12:16) carries a stale status for its second site, Adenauerstraße 14-16.
    credits: ["mobilithek_afir_enbw_dyn", "mobilithek_afir_enbw_stat", "bnetza_lsr", "osm"],
    names: { brand: "EnBW", address: "Schumanstraße 4, Würselen", site: "EnBW" },
    values: { kw: "300", euro: "0", cent: "70", asOf: "14.12.2026, 11:43" },
  },
  {
    key: "ecomove",
    domain: "charging",
    added: "v1.8.10",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.ecomove.q",
    // find_charging_station {place: "Schiffbeker Weg 299, Hamburg", limit: 2}, re-asked 2026-12-14 11:36: "Schiffbeker Weg 299, 22043 Hamburg (JOLT Energy) — bis 350 kW, 0,833 €/kWh, Status von 11.12. — möglicherweise veraltet". Stand 11:36.
    credits: ["mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "osm"],
    names: { site: "JOLT Energy", address: "Schiffbeker Weg 299, Hamburg" },
    values: { kw: "350", euro: "0", cent: "833", t: "11.12.", asOf: "14.12.2026, 11:36" },
  },
  {
    key: "ocpdb",
    domain: "charging",
    added: "v1.8.12",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.ocpdb.q",
    // find_charging_station {place: "Ottostraße 7, 50823 Köln", limit: 1}, re-asked 2026-12-14 12:02 (three earlier tries lost the connection): "[LIS-K] Ottostraße 7, 50823 Köln (TankE GmbH) — 52 m, CCS2 50 kW / Typ 2 22 kW, 0,49 €/kWh netto, 2 von 2 frei". Stand 12:02.
    credits: ["mobilithek_afir_chargecloud_stat", "ocpdb_chargecloud", "osm"],
    names: { address: "Ottostraße 7, 50823 Köln" },
    values: { free: "2", total: "2", kw: "50", euro: "0", cent: "49", asOf: "14.12.2026, 12:02" },
  },
  {
    key: "lsr",
    domain: "charging",
    added: "v1.8.12",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.lsr.q",
    // find_charging_station {place: "Friedrich-Ebert-Straße 51, Leipzig", limit: 1}, re-asked 2026-12-14 ~11:50: "Friedrich-Ebert-Str. 51, 04109 Leipzig (Stadtwerke Leipzig GmbH) — 19 m, bis 170 kW, laut Ladesäulenregister", no status. Stand 14.12.2026, 02:37; the answer names no other register date, so the register's Stand is that day (was 01.09.2026 from the 30.11 notes).
    credits: ["bnetza_lsr", "osm"],
    names: { address: "Friedrich-Ebert-Straße 51, Leipzig" },
    values: { m: "19", kw: "170", register: "14.12.2026", asOf: "14.12.2026, 02:37" },
  },
  {
    key: "charger",
    domain: "charging",
    added: "v1.8.1",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.charger.q",
    // find_charging_station {place: "Martin-Luther-Platz 26, Düsseldorf", limit: 2}, re-asked 2026-12-14 11:48: "2. Parkhaus Schadow Arkaden, Martin-Luther-Platz 26 (Ladenetz) — 11 Ladepunkte, 7 frei, 3 belegt, Status von 07:09 — möglicherweise veraltet".
    credits: ["mobilithek_afir_eclearing_dyn", "mobilithek_afir_eclearing_stat", "bnetza_lsr", "osm"],
    names: { address: "Martin-Luther-Platz 26, Düsseldorf", site: "Parkhaus Schadow Arkaden" },
    values: { free: "7", busy: "3", t: "14.12., 07:09", asOf: "14.12.2026, 11:48" },
  },
];
