# The pages and their rules

Which pages the site has, how their addresses are made, and the rules a reader cannot see in the code at once.
The page map is `packages/web/src/site/pages.ts`; what a building block looks like is in
[the component contract](../packages/web/design/components.md).

## Addresses

The route words are the same in every language; only the language token changes.

| Page | Address | Notes |
|---|---|---|
| home | `/<lang>` | the place shown is chosen by the reader, or found from the request's address |
| motorway | `/<lang>/autobahn/a7` | another spelling of the number leads to this address |
| motorway exit | `/<lang>/autobahn/a3/exit-16-breitscheid` | the motorway's page, opened at that junction |
| federal and Land road | `/<lang>/road/b51` | |
| place | `/<lang>/place/<slug>` | |
| station | `/<lang>/station/<slug>` | a stop near it: `/<lang>/station/<slug>/stop/<key>` |
| Land | `/<lang>/state/hessen` | |
| fuel station, charging site | `/<lang>/fuel/<slug>`, `/<lang>/charging/<slug>` | the slug is the description; a short key is added only where two pages share it, and a former slug leads to the present one |

- **An interchange has one address.** It is an exit of every motorway it joins, and each of those pages names the same
  canonical one (`packages/web/src/features/motorway/head.ts`).
- **What an address answers** when its object moved, closed or cannot be told is decided in one place,
  `packages/web/src/lib/page-answer.ts`.

## Rules the pages keep

- **Traffic light.** Green only on current data; a red or yellow light stays when the data is old, with its age
  (`lampOn` in `packages/web/src/blocks/common.ts`).
- **Freshness of a panel** on a motorway page is a shape and a word, never a colour alone: live, delayed, stale or
  reference data (`packages/web/src/blocks/motorway-card.ts`).
- **The reader's position** is asked of the browser after a click on "use my location", or on the home when the
  permission was already given. It is rounded to a cell of about 500 m on the device. The exact position leaves the
  device in one request only, in its body, never in an address, and is stored nowhere
  (`packages/web/src/location/island/locate.ts`).
- **Fuel prices** of a place are asked for when its fuel card comes into view; the place page's own HTML holds none. The
  fuel board `/<lang>/fuel` shows prices, so `robots.txt` keeps the crawlers that collect texts for AI training off it.
- **Truck-parking occupancy** of Toll Collect's Stellplatz-Informationsdienst appears only after the reader accepts the
  terms of use, section 2. The browser remembers that acceptance, and "forget my acceptance" takes it back
  (`packages/web/src/lib/sid.ts`).
- **Power classes of a charger:** AC up to 22 kW, HPC from 150 kW, DC between. A site with Type 2 plugs only is AC up to
  43.5 kW (`packages/web/src/features/charging/power.ts`).
- **Maps.** The line of a motorway comes from the BASt's location code list, the outlines from the BKG. Below a radius of
  25 km the borders of the finer BKG set are drawn too. OpenStreetMap's streets are context under the marks.
