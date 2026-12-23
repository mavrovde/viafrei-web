/**
 * Whether an answer holds to a schema of the contract: the keywords the contract uses are read, and one that is not read
 * is a violation, so a check never passes on a schema it skipped.
 */
export type Schema = Readonly<Record<string, unknown>>;

/** The keywords the validator reads, and those that only describe. */
const READ = new Set(["$ref", "type", "properties", "required", "additionalProperties", "items", "enum", "minimum", "maximum", "minItems", "maxItems", "format", "pattern"]);
const DESCRIBE = new Set(["description", "examples", "title", "deprecated", "x-proposed", "x-release"]);
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const typeOf = (v: unknown): string => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v);

/** The paths in `v` where it breaks `s`; empty when it conforms. */
export function violationsOf(v: unknown, s: Schema, schemas: Readonly<Record<string, Schema>>, at = "$"): string[] {
  const out: string[] = [];
  for (const k of Object.keys(s)) if (!READ.has(k) && !DESCRIBE.has(k) && !k.startsWith("x-")) out.push(`${at}: the schema keyword ${k} is not read`);
  if (typeof s["$ref"] === "string") {
    const name = s["$ref"].replace("#/components/schemas/", "");
    const target = schemas[name];
    return target === undefined ? [...out, `${at}: no schema ${name}`] : [...out, ...violationsOf(v, target, schemas, at)];
  }
  const t = typeOf(v);
  if (s["type"] !== undefined) {
    const types = (Array.isArray(s["type"]) ? s["type"] : [s["type"]]) as string[];
    if (!types.includes(t) && !(t === "integer" && types.includes("number"))) return [...out, `${at}: ${t}, not ${types.join("|")}`];
  }
  if (Array.isArray(s["enum"]) && !s["enum"].includes(v)) out.push(`${at}: ${JSON.stringify(v)} is not one of the enum`);
  if (typeof v === "number") {
    if (typeof s["minimum"] === "number" && v < s["minimum"]) out.push(`${at}: below ${String(s["minimum"])}`);
    if (typeof s["maximum"] === "number" && v > s["maximum"]) out.push(`${at}: above ${String(s["maximum"])}`);
    if (s["format"] === "int64" && !Number.isInteger(v)) out.push(`${at}: not an integer`);
  }
  if (typeof v === "string" && s["format"] === "date-time" && !DATE_TIME.test(v)) out.push(`${at}: not a date-time`);
  if (typeof v === "string" && s["format"] === "date" && !DATE.test(v)) out.push(`${at}: not a date`);
  if (typeof v === "string" && typeof s["pattern"] === "string" && !new RegExp(s["pattern"], "u").test(v)) out.push(`${at}: does not match ${s["pattern"]}`);
  if (t === "array" && typeof s["maxItems"] === "number" && (v as unknown[]).length > s["maxItems"]) out.push(`${at}: more than ${String(s["maxItems"])} items`);
  if (t === "array" && typeof s["minItems"] === "number" && (v as unknown[]).length < s["minItems"]) out.push(`${at}: fewer than ${String(s["minItems"])} items`);
  if (t === "array" && s["items"] !== undefined) (v as unknown[]).forEach((x, i) => out.push(...violationsOf(x, s["items"] as Schema, schemas, `${at}[${String(i)}]`)));
  if (t === "object") {
    const o = v as Record<string, unknown>;
    const props = (s["properties"] ?? {}) as Readonly<Record<string, Schema>>;
    for (const r of (s["required"] ?? []) as string[]) if (!(r in o)) out.push(`${at}.${r}: required, absent`);
    for (const [k, x] of Object.entries(o)) {
      const p = props[k];
      if (p !== undefined) out.push(...violationsOf(x, p, schemas, `${at}.${k}`));
      else if (s["additionalProperties"] === false) out.push(`${at}.${k}: not in the schema`);
      else if (typeof s["additionalProperties"] === "object") out.push(...violationsOf(x, s["additionalProperties"] as Schema, schemas, `${at}.${k}`));
    }
  }
  return out;
}
