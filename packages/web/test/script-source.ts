/** The source of the page's scripts that are written as modules, the modules one after the other: what a test says of the code itself. */
import { readdirSync, readFileSync } from "node:fs";

const modulesOf = (folder: string): string => {
  const dir = new URL(`../src/${folder}/`, import.meta.url);
  return readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .sort((a, b) => a.localeCompare(b))
    .map((f) => readFileSync(new URL(f, dir), "utf8"))
    .join("\n");
};
/** The place island's. */
export const ISLAND_SOURCE: string = modulesOf("location/island");
/** The card refresh's. */
export const REFRESH_SOURCE: string = modulesOf("lib/card-refresh");
