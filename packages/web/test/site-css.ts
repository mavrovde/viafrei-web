/** The site's own rules as the bundler ships them: `src/styles/site.css` with each file it imports put in its place. */
import { readFileSync } from "node:fs";

const STYLES = new URL("../src/styles/", import.meta.url);

export const SITE_CSS_PARTS: readonly string[] = [...readFileSync(new URL("site.css", STYLES), "utf8").matchAll(/^@import "\.\/([^"]+)";$/gmu)].map((m) => m[1] ?? "");

export const siteCss = (): string => SITE_CSS_PARTS.map((f) => readFileSync(new URL(f, STYLES), "utf8")).join("\n");
