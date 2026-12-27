/** The place island's source (`src/location/island/`), its modules one after the other: what a test says of the code itself. */
import { readdirSync, readFileSync } from "node:fs";

const DIR = new URL("../src/location/island/", import.meta.url);
export const ISLAND_SOURCE: string = readdirSync(DIR)
  .filter((f) => f.endsWith(".ts"))
  .sort((a, b) => a.localeCompare(b))
  .map((f) => readFileSync(new URL(f, DIR), "utf8"))
  .join("\n");
