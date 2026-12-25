import { existsSync } from "node:fs";
import { join } from "node:path";

/** Where the build machines and a developer's laptop keep `git` and `gh`: the system's own folder first. */
const TOOL_DIRS = ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"] as const;

/** The full path of a command-line tool, so that a script never runs whatever `PATH` happens to name first. */
export function toolPath(name: "git" | "gh", exists: (path: string) => boolean = existsSync): string {
  const found = TOOL_DIRS.map((dir) => join(dir, name)).find(exists);
  if (found === undefined) throw new Error(`${name} is in none of ${TOOL_DIRS.join(", ")}`);
  return found;
}
