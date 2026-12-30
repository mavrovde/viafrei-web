/**
 * How wide a caption's text (13 px) is drawn, px, in the widest font a reader's system is likely to have (DejaVu Sans, a
 * Linux desktop's): a phone's own is narrower, so what fits here fits there. The advance of each letter of the Latin
 * alphabet and of the signs a credit is made of, by thousandths of the font's height; of any other the widest of its kind.
 */
const ADVANCE: readonly (readonly [letters: string, width: number])[] = [
  ["ijl'", 278], ["I", 295], [" .,|·", 318], [":;", 337], ["f/", 352], ["-", 361], ["()t!", 401], ["r", 411], ["s", 521], ["z", 525], ["c", 550],
  ["vxky", 592], ["L", 557], ["F", 575], ["J", 295], ["T", 611], ["aeoäéèêàáô", 616], ["ß", 630], ["bdghnpquüö0123456789SEÜ", 636], ["BVAXYZÄPK", 686], ["RC", 698], ["DGHNOQUÖ", 788],
  ["w", 818], ["M", 863], ["m", 974], ["W", 989], ["©—…%@", 1000],
];
const WIDTHS: ReadonlyMap<string, number> = new Map(ADVANCE.flatMap(([letters, w]) => [...letters].map((x) => [x, w] as const)));
const other = (x: string): number => (/[шщжюыфмЖШЩЮЫМФωΩ]/u.test(x) ? 1080 : /\p{Lu}/u.test(x) ? 800 : 660);
export const textWidth = (text: string): number => ([...text].reduce((sum, x) => sum + (WIDTHS.get(x) ?? other(x)), 0) * 13) / 1000;
