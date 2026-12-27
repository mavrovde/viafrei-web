/**
 * What a judge process loads in the place of a module (`judge.ts`): a judged one with its mutants in it, and the scripts
 * a page carries as text. Those are joined from modules by the build (`inline-min.ts`) and their tests run the text, so
 * it is joined here from the same changed modules, and a mutant of a module is one of the shipped script as well.
 */
import { join } from "node:path";
import { build } from "esbuild";
import { asFunction, joining, MODULE_SCRIPTS } from "../inline-min.js";
import { mutantsOf, switched } from "./mutants.js";

const INLINE = "/src/generated/inline-scripts.json";

/** The judged modules with every mutant behind its switch, by their absolute paths; `first` is the number of a module's first mutant. */
export const textsOf = (root: string, files: readonly { readonly file: string; readonly first: number }[], read: (path: string) => string): ReadonlyMap<string, string> =>
  new Map(
    files.map(({ file, first }) => {
      const text = read(join(root, file));
      return [join(root, file), switched(text, mutantsOf(file, text), first)] as const;
    }),
  );

/** The text loaded for a module's `id` whose own text is `code`; undefined: its own. */
export function loadedAs(id: string, code: string, texts: ReadonlyMap<string, string>): string | undefined | Promise<string> {
  const path = id.split("?")[0] ?? "";
  if (path.endsWith(INLINE)) return withModules(code, texts);
  // a module read as text (`?raw`: the styles look for the classes it writes) stays the text it is
  return /[?&]raw\b/.test(id) ? undefined : texts.get(path);
}

/** The generated scripts, those with a judged module in them joined anew from the changed texts. */
async function withModules(json: string, texts: ReadonlyMap<string, string>): Promise<string> {
  const scripts = JSON.parse(json) as Record<string, string>;
  for (const script of Object.keys(MODULE_SCRIPTS) as (keyof typeof MODULE_SCRIPTS)[]) {
    let touched = false;
    const changed = {
      name: "mutation",
      setup(b: { onLoad(o: { filter: RegExp }, f: (a: { path: string }) => { contents: string; loader: "ts" } | undefined): void }): void {
        b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
          const contents = texts.get(path);
          if (contents === undefined) return undefined;
          touched = true;
          return { contents, loader: "ts" };
        });
      },
    };
    const { outputFiles } = await build({ ...joining(script), plugins: [changed] });
    if (touched) scripts[script] = asFunction(script, outputFiles?.[0]?.text ?? "");
  }
  return JSON.stringify(scripts);
}
