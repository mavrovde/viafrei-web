/**
 * The browser suites' Autohof (#1188 AC 1, `energy-autohof.ts`) over the API stand-in (`api-world.ts`): the charging
 * site and the fuel station of the digest fixture's Autohof Kitzingen-Schwarzach, at its point, as `getChargingSite`
 * and `getFuelStation` answer them by their page slugs, over the mock's recorded answer (its charge points and prices
 * stay the mock's). Their town is Kitzingen: `api-world-places.ts` names the Gemeinde at that point.
 */
import { AUTOHOF_CHARGING_SLUG, AUTOHOF_FUEL_SLUG } from "./energy-autohof.js";

/** The Autohof's point and address, the fixture's. */
export const AUTOHOF_AT = { lat: 49.7425, lon: 10.1467 } as const;
const STREET = "Gewerbegebiet an der Bundesautobahn A 3 Würzburg–Nürnberg";
const OPERATOR = "Autohof Kitzingen Schnellladepark Betriebsgesellschaft mbH & Co. KG";
const SITE_NAME = "Schnellladepark am Autohof Kitzingen-Schwarzach, Nord- und Südseite";

/** GET /v1/charging-options/{chargingId} for the Autohof's page slug: its fields over the mock's site; undefined otherwise. */
export function autohofCharging(id: string): Record<string, unknown> | undefined {
  if (id !== AUTOHOF_CHARGING_SLUG) return undefined;
  return { name: SITE_NAME, operator: OPERATOR, location: AUTOHOF_AT, slug: AUTOHOF_CHARGING_SLUG, address: { street: STREET, number: "1", postcode: "97318", city: "Kitzingen" } };
}

/** GET /v1/fuel-options/{fuelId} for the Autohof's page slug: its fields over the mock's station; undefined otherwise. */
export function autohofFuel(id: string): Record<string, unknown> | undefined {
  if (id !== AUTOHOF_FUEL_SLUG) return undefined;
  return { name: "Autohof Kitzingen-Schwarzach Tank- und Rastanlage", brand: "Autohof Kitzingen Tankstelle", location: AUTOHOF_AT, slug: AUTOHOF_FUEL_SLUG, address: { street: STREET, number: "1", postcode: "97318", place: "Kitzingen" } };
}

/** Every Autohof request the world answers, for the contract test: each field it sets (the rest is the mock's recorded site). */
export const ENERGY_REQUESTS: readonly { readonly template: string; readonly url: string; readonly only: string }[] = [
  ...["name", "operator", "location", "slug", "address"].map((only) => ({ template: "/v1/charging-options/{chargingId}", url: `/v1/charging-options/${AUTOHOF_CHARGING_SLUG}`, only })),
  ...["name", "brand", "location", "slug", "address"].map((only) => ({ template: "/v1/fuel-options/{fuelId}", url: `/v1/fuel-options/${AUTOHOF_FUEL_SLUG}`, only })),
];
