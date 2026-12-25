/**
 * Every text of the language files is printed somewhere: its key is named by the site's code, or its group is read by a
 * name the code puts together. A text nobody prints is translated 22 times for nothing.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../src");
const FILES = ["blocks/copy/de.json", "home/copy/de.json", "i18n/de.json", "news/i18n/de.json"];
/** Groups whose keys the code does not write out: `<file> <group>`, and who makes the name. */
const BUILT: Readonly<Record<string, string>> = {
  "blocks/copy/de.json entries.workFacts.paths": "the closed path the API names",
  "blocks/copy/de.json entries.workFacts.pathsToCome": "the same, before the works begin",
  "blocks/copy/de.json mw.amenity": "the amenity the API names",
  "blocks/copy/de.json mw.lorry.kind": "the kind of a lorry rule",
  "blocks/copy/de.json mw.ban.holiday": "the holiday the API names",
  "blocks/copy/de.json place.needs.kind": "the kind of a place nearby",
  "blocks/copy/de.json place.speed": "the kind of a speed check and what it enforces",
  "blocks/copy/de.json place.city": "the classes a city's own data is given in",
  "home/copy/de.json cityNames": "the city's key",
  "i18n/de.json devPage.prompts": "the prompt's name in the MCP catalogue",
  "i18n/de.json bizPage": "the number of the use case",
};

const code = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:ts|astro)$/u.test(f)).map((f) => readFileSync(join(SRC, f), "utf8")).join("\n");
const words = new Set(code.match(/\w+/gu));
const leaves = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]: [string, unknown]) => (typeof v === "object" && v !== null ? leaves(v, `${at}${k}.`) : [`${at}${k}`]));

describe("the texts of the language files", () => {
  it("each is read by the code", () => {
    const read = new Set<string>();
    const unread = FILES.flatMap((file) =>
      leaves(JSON.parse(readFileSync(join(SRC, file), "utf8")) as object).filter((key) => {
        const group = Object.keys(BUILT).find((g) => `${file} ${key}`.startsWith(`${g}.`));
        const name = key.split(".").filter((part) => !/^\d+$/u.test(part)).at(-1) ?? key;
        if (words.has(name)) return false;
        if (group !== undefined) read.add(group);
        return group === undefined;
      }).map((key) => `${file} ${key}`),
    );
    expect(unread, "delete the text in all languages, or name its group in BUILT").toEqual([]);
    expect(Object.keys(BUILT).filter((g) => !read.has(g)), "no longer needed").toEqual([]);
  });
});
