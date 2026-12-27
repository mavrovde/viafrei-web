/**
 * What the type checker says of a mutant: one it refuses is a bug that nobody can write, since the build stops on it. Each
 * mutant asked about becomes a copy of its file beside it, in memory alone, and one program holds many copies: the
 * modules they import are read once.
 */
import { join } from "node:path";
import ts from "typescript";
import type { Change } from "./mutants.js";

/** The copies in one program: more of them take more memory at a time, fewer read the site's types more often. */
const AT_ONCE = 400;

type Asked = { readonly text: string; readonly changes: readonly Change[] };

/** Those of the modules' changes that are asked of the checker (`Change.ifRefused`) and that it refuses. */
export function refusedBy(root: string, modules: readonly Asked[]): ReadonlySet<Change> {
  const site = ts.getParsedCommandLineOfConfigFile(join(root, "packages/web/tsconfig.json"), { composite: false, incremental: false, declaration: false, noEmit: true }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, " ")); } });
  if (site === undefined) throw new Error("mutation: the site's tsconfig.json cannot be read");
  const copies = new Map<string, string>();
  const asked: { readonly change: Change; readonly path: string; readonly source: string }[] = [];
  for (const { text, changes } of modules) {
    const mine = changes.filter((c) => c.why === null && c.ifRefused !== null);
    for (const [i, change] of mine.entries()) {
      const beside = join(root, change.file.replace(/\.ts$/, ""));
      const path = `${beside}.mutant${String(i)}.ts`;
      const source = `${beside}.source.ts`;
      copies.set(source, text);
      copies.set(path, `${text.slice(0, change.start)}(${change.now})${text.slice(change.end)}`);
      asked.push({ change, path, source });
    }
  }
  const host = withCopies(ts.createCompilerHost(site.options), copies);
  const ambient = site.fileNames.filter((f) => f.endsWith(".d.ts"));
  const refused = new Set<Change>();
  for (let i = 0; i < asked.length; i += AT_ONCE) {
    const part = asked.slice(i, i + AT_ONCE);
    const program = ts.createProgram([...ambient, ...new Set(part.flatMap((a) => [a.source, a.path]))], site.options, host);
    const errors = (path: string): string[] => {
      const file = program.getSourceFile(path);
      return file === undefined ? [] : [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)].map((d) => `${String(d.code)} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`);
    };
    for (const { change, path, source } of part) {
      // an error the source has as well is not the mutant's
      const known = new Set(errors(source));
      if (errors(path).some((e) => !known.has(e))) refused.add(change);
    }
  }
  return refused;
}

/** A compiler host that finds the copies too, and reads every other file once. */
function withCopies(host: ts.CompilerHost, copies: ReadonlyMap<string, string>): ts.CompilerHost {
  const read = new Map<string, ts.SourceFile | undefined>();
  return {
    ...host,
    fileExists: (path) => copies.has(path) || host.fileExists(path),
    readFile: (path) => copies.get(path) ?? host.readFile(path),
    getSourceFile: (path, options, ...rest) => {
      const copy = copies.get(path);
      if (copy !== undefined) return ts.createSourceFile(path, copy, options, true);
      if (!read.has(path)) read.set(path, host.getSourceFile(path, options, ...rest));
      return read.get(path);
    },
  };
}
