/** A template with one `{slot}` split around it, so that an element can stand in the slot and the rest stays text. */
export function around(template: string, slot: string): readonly [string, string] {
  const mark = `{${slot}}`;
  const i = template.indexOf(mark);
  return i < 0 ? [template, ""] : [template.slice(0, i), template.slice(i + mark.length)];
}
