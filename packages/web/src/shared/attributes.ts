/** Reading the attributes of the site's own markup back. */

const VALUES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
export const unescapeAttr = (s: string): string => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity: string) => VALUES[entity] ?? "");

/** The value of the attribute `name` in a tag's attributes, its entities resolved; null when it has none. */
export function attributeOf(attributes: string, name: string): string | null {
  const m = new RegExp(` ${name}="([^"]*)"`).exec(attributes);
  return m === null ? null : unescapeAttr(m[1] ?? "");
}

/** A value fit to be shown: some text of at most `limit` characters, no markup and no hole left in it, `must` named in it. */
export function shownValue(v: string | null, limit: number, must: string | null = null): string | null {
  const text = v?.trim() ?? "";
  if (text === "" || text.length > limit || /[<>{}]|\bundefined\b|\bnull\b/.test(text)) return null;
  return must === null || text.includes(must) ? text : null;
}
