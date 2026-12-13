/**
 * The motorway pages' icon sprite (#987, #986): the symbols every `<use href="#mwi-…">` of the page points at — the
 * filter bar's, the cards' heads and the freshness signs. Our own drawings on a 16-unit grid
 * (`packages/design/icon/README.md`), `currentColor` so they follow both themes, one inline sprite per page (no request,
 * the CSP holds). The digest's fragment carried this sprite; viafrei-api answers data, so the site draws it.
 */
/** Each symbol's drawing (inside a 16 × 16 view box; strokes in `currentColor`, 1.5 wide, round ends). */
export const ICON_SYMBOLS: Readonly<Record<string, string>> = {
    // a no-entry disc: the ring and its bar (Zeichen 267's plain shape)
    "mwi-closures": `<circle cx="8" cy="8" r="6.5"/><path d="M4.5 8h7" stroke-width="2.5"/>`,
    // a queue of cars
    "mwi-jams": `<path d="M1.5 10V7.5l1-2h4l1 2V10zM8.5 10V7.5l1-2h4l1 2V10zM3 11.5v1M6 11.5v1M10 11.5v1M13 11.5v1"/>`,
    // a warning triangle with "!"
    "mwi-warnings": `<path d="M8 1.8 15 14.2H1z"/><path d="M8 6.2v3.8M8 12v.3"/>`,
    // a cloud with a warning mark
    "mwi-weather": `<path d="M4.5 12a3 3 0 0 1-.4-6 4 4 0 0 1 7.7-.6A3.3 3.3 0 0 1 12 12z"/><path d="M8 7v2.5M8 11v.2"/>`,
    // a thermometer with a snowflake
    "mwi-roadweather": `<path d="M4.5 2.8a1.3 1.3 0 0 1 2.6 0v6.4a2.6 2.6 0 1 1-2.6 0z"/><path d="M11.5 2v7M8.9 3.5l5.2 4M8.9 7.5l5.2-4"/>`,
    // a worker with a shovel (Zeichen 123's plain shape)
    "mwi-roadworks": `<circle cx="7.5" cy="3" r="1.4"/><path d="M7 5.2 5.8 9.8l2 4.4M5.8 9.8 4 14.2M6.6 6.6l3.6 1.8 1.6 4M3 8.4l3.4-1.8M10.3 12.4h3.2"/>`,
    // a calendar
    "mwi-planned": `<rect x="2" y="3" width="12" height="11" rx="1.2"/><path d="M2 6.5h12M5 1.5v3M11 1.5v3M5 9.5h2M9 9.5h2M5 12h2"/>`,
    // a U-shaped arrow
    "mwi-detours": `<path d="M4 14.5V7a4 4 0 0 1 8 0v6"/><path d="m9.5 10.5 2.5 2.7 2.5-2.7"/>`,
    // an "i" in a circle
    "mwi-messages": `<circle cx="8" cy="8" r="6.5"/><path d="M8 7.2v4.3M8 4.6v.2"/>`,
    // a lorry
    "mwi-lorry": `<path d="M1 4h8.5v7.5H1zM9.5 6.5h3l2.5 3v2h-5.5"/><circle cx="4" cy="12.5" r="1.4"/><circle cx="12" cy="12.5" r="1.4"/>`,
    // a "P"
    "mwi-parking": `<rect x="1.5" y="1.5" width="13" height="13" rx="2"/><path d="M6 12V4h2.6a2.2 2.2 0 0 1 0 4.4H6"/>`,
    // a plug
    "mwi-charging": `<path d="M5.5 1.5v3M10.5 1.5v3M3.5 4.5h9v2.5a4.5 4.5 0 0 1-9 0zM8 11.5v3"/>`,
    // a fuel pump
    "mwi-fuel": `<path d="M2.5 14.5V3A1.5 1.5 0 0 1 4 1.5h4A1.5 1.5 0 0 1 9.5 3v11.5M1.5 14.5h9M2.5 6.5h7M9.5 8.5H11a1 1 0 0 1 1 1V12a1 1 0 0 0 2 0V5.8l-2-2.3"/>`,
    // a camera
    "mwi-cameras": `<rect x="1.5" y="4.5" width="13" height="9" rx="1.5"/><circle cx="8" cy="9" r="2.4"/><path d="M5.6 4.5 6.6 2.5h2.8l1 2"/>`,
    // #1304: a speedometer — a dial and its needle (the published speed-enforcement locations)
    "mwi-speed": `<path d="M2 12a6 6 0 1 1 12 0M8 12l3-4.5M1.5 12h2M12.5 12h2M8 5.5v1.5"/>`,
    // a bridge arch
    "mwi-bridges": `<path d="M1 5.5h14M2.5 5.5v8M13.5 5.5v8M4.5 13.5V11a3.5 3.5 0 0 1 7 0v2.5"/>`,
    // a border post with its flag
    "mwi-borders": `<path d="M3.5 15V1.5M3.5 2.5h9l-2 3 2 3h-9M1.5 15h4"/>`,
    // lane mwB's two kinds (#998 crossings, #999 cities), drawn here so the merge only gives them their tier and sources:
    // an interchange (two roads crossing over a loop) and a town skyline
    "mwi-crossings": `<path d="M8 1.5v13M1.5 8h13"/><path d="M8 4.5a3.5 3.5 0 1 1-3.5 3.5"/>`,
    "mwi-cities": `<path d="M1.5 14.5h13M2.5 14.5V7l3-2v9.5M5.5 14.5V3.5h4v11M9.5 14.5V8h4v6.5M7 6h1M7 8.5h1M7 11h1M11 10.5h1"/>`,
    // #986: the freshness shapes
    "mwi-f-live": `<circle cx="8" cy="8" r="5" fill="currentColor" stroke="none"/>`,
    "mwi-f-delayed": `<circle cx="8" cy="8" r="5"/><path d="M8 3a5 5 0 0 0 0 10z" fill="currentColor" stroke="none"/>`,
    "mwi-f-stale": `<circle cx="8" cy="8" r="6.2"/><path d="M8 4.4v4.6M8 11.3v.2" stroke-width="2"/>`,
    "mwi-f-ref": `<path d="M1.8 3.6c2-1 4.2-1 6.2.6 2-1.6 4.2-1.6 6.2-.6v9.6c-2-1-4.2-1-6.2.6-2-1.6-4.2-1.6-6.2-.6zM8 4.2v9.6"/>`,
};
/** The page's one sprite: the symbols `html` uses, hidden, placed before anything that uses them ("" when none). */
export function iconSprite(html: string): string {
  const used = new Set([...html.matchAll(/<use href="#(mwi-[a-z-]+)"/gu)].map((m) => m[1]));
  const symbols = Object.entries(ICON_SYMBOLS)
    .filter(([id]) => used.has(id))
    .map(([id, d]) => `<symbol id="${id}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</symbol>`)
    .join("");
  return symbols === "" ? "" : `<svg class="mwi-sprite" aria-hidden="true" focusable="false" width="0" height="0">${symbols}</svg>`;
}
