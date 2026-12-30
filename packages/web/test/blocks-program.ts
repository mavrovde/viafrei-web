/** The site's code as the compiler sees it, and which of the blocks' words (`blocks/copy/de.json`) a name in it is. */
import { join } from "node:path";
import ts from "typescript";

const WEB = join(import.meta.dirname, "..");
export const SRC = join(WEB, "src");
export const BLOCKS = "blocks/copy/de.json";

type BlocksProgram = {
  readonly program: ts.Program;
  readonly checker: ts.TypeChecker;
  /** The dotted keys of the German file a symbol is declared as; none for anything else. */
  readonly keyOf: (s: ts.Symbol | undefined) => readonly string[];
};

export function blocksProgram(): BlocksProgram {
  const config = ts.getParsedCommandLineOfConfigFile(join(WEB, "tsconfig.json"), { noEmit: true }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined });
  const program = ts.createProgram(ts.sys.readDirectory(SRC, [".ts"]), { ...config?.options, noEmit: true });
  const keyOf = (s: ts.Symbol | undefined): readonly string[] =>
    (s?.declarations ?? []).flatMap((d) => {
      if (!d.getSourceFile().fileName.endsWith(BLOCKS)) return [];
      const path: string[] = [];
      for (let n: ts.Node = d; !ts.isSourceFile(n); n = n.parent) if (ts.isPropertyAssignment(n)) path.unshift((n.name as ts.StringLiteral).text);
      return [path.join(".")];
    });
  return { program, checker: program.getTypeChecker(), keyOf };
}
