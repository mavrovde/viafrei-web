/** A site's address as one line, and the page's heading of a town and a street. */
import { isSpace, runEnd, runStart } from "../../lib/text-scan.js";

const houseNumberShown = (raw: string | null): string | null => (raw === null || !/[1-9]/u.test(raw) ? null : raw.trim());
/** Every run of asterisks, with the white space around it, as one space; read once, so no text can make it slow. */
function starRunsAsSpace(text: string): string {
  let out = "";
  let from = 0;
  for (let star = text.indexOf("*"); star >= 0; star = text.indexOf("*", from)) {
    out += `${text.slice(from, runStart(text, star, isSpace, from))} `;
    from = runEnd(text, runEnd(text, star, (ch) => ch === "*"), isSpace);
  }
  return out + text.slice(from);
}
export function streetLine(street: string | null, houseNumber: string | null): string | null {
  const name = starRunsAsSpace(street ?? "").trim();
  if (name === "") return null;
  const no = houseNumberShown(houseNumber);
  if (no === null) return name;
  const spelled = [...no.replace(/\s+/gu, "")].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)).join(String.raw`\s*`);
  return new RegExp(String.raw`\S\s+${spelled}$`, "iu").test(name) ? name : `${name} ${no}`;
}
export const addressOf = (street: string | null, no: string | null, city: string | null): string | null => {
  const out = [streetLine(street, no) ?? "", city ?? ""].filter((x) => x.trim() !== "").join(", ");
  return out === "" ? null : out;
};
/** The characters a page heading may hold and still stand in two lines at 375 px. */
const HEADING_MAX = 34;

/** The heading's first part always; each later part only while the whole stays within {@link HEADING_MAX}. */
export function fitHeading(first: string, ...rest: readonly (string | null)[]): string {
  let out = first.trim();
  for (const r of rest) {
    const x = (r ?? "").trim();
    if (x !== "" && `${out}, ${x}`.length <= HEADING_MAX) out = `${out}, ${x}`;
  }
  return out;
}
/** "Köln, Venloer Str.": the town and the street without its number, as far as two lines hold them. */
export function placeHeading(town: string | null, street: string | null): string | null {
  const t = (town ?? "").trim();
  if (t === "") return (street ?? "").trim() === "" ? null : fitHeading((street ?? "").trim());
  return fitHeading(t, street);
}
