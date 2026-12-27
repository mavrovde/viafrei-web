/**
 * How near a test file stands to a module, by the imports between them. The module's own tests are asked first about its
 * mutants (`verdicts.ts`): many page tests come by every line of a cache or a card and notice little of it, and a module
 * that no test names (it is a part of another) has tests of its own all the same: those of the module it is a part of.
 */
import { dirname, join, normalize } from "node:path";

/** The files a source names by a relative path, a `.js` as the `.ts` it is built from. */
function namedBy(file: string, text: string): string[] {
  return [...text.matchAll(/["'](\.{1,2}\/[^"'\n?]+)["'?]/gu)].map(([, to = ""]) => normalize(join(dirname(file), to)).replace(/\.js$/, ".ts"));
}

/**
 * Per module, how near each test file is: 0 for the fewest imports to it of any test, 1 for one import more. A file that
 * is not named is farther away, or comes by it on a road that no import tells (a page the test renders). `read` answers a
 * file's text, null for one that is not there.
 */
export function nearTests(modules: readonly string[], tests: readonly string[], read: (file: string) => string | null): ReadonlyMap<string, 0 | 1>[] {
  const importers = new Map<string, Set<string>>();
  const seen = new Set<string>(tests);
  for (const file of seen) {
    const text = read(file);
    if (text === null) continue;
    for (const to of namedBy(file, text)) {
      importers.set(to, (importers.get(to) ?? new Set()).add(file));
      seen.add(to);
    }
  }
  const isTest = new Set(tests);
  return modules.map((m) => {
    const near = new Map<string, 0 | 1>();
    const met = new Set([m]);
    let ring = [m];
    let more = 2; // the nearest ring with a test in it, and the next one
    while (ring.length > 0 && more > 0) {
      ring = ring.flatMap((f) => [...(importers.get(f) ?? [])]).filter((f) => !met.has(f) && met.add(f));
      const found = ring.filter((f) => isTest.has(f));
      for (const f of found) near.set(f, more === 2 ? 0 : 1);
      if (found.length > 0 || more === 1) more--;
    }
    return near;
  });
}
