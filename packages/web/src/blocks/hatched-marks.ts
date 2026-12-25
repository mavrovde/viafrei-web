/**
 * The hatch over the maps' roadworks marks (`path` of round dots, each `width` wide): drawn inside the mark's own dot, which
 * stays as its ring, so a roadworks mark looks as its key in the legend does and no other mark does. `id` names the
 * pattern, one for each map of a page.
 */
export function hatchedHtml(id: string, path: string, width: number): string {
  // a short road's map is small: a tenth of its unit would round the hatch away
  const round = (v: number): string => String(Math.round(v * 1000) / 1000);
  const step = width / 3;
  const [w, half] = [round(step), round(step / 2)];
  return (
    `<defs><pattern id="${id}" width="${w}" height="${w}" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">` +
    `<rect class="mw-hatch__ground" width="${w}" height="${w}"/><rect class="mw-hatch__line" width="${half}" height="${w}"/></pattern></defs>` +
    `<path class="mw-hatched" d="${path}" stroke="url(#${id})" stroke-width="${round(width * 0.8)}"/>`
  );
}
