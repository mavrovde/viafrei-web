/** The judged mutants of a text by the syntax tree alone, as if the type checker refused every question of a shape. */
import { changesIn, settled, type Mutant } from "../../scripts/mutation/mutants.js";

export const mutantsOf = (file: string, text: string): readonly Mutant[] => settled(changesIn(file, text), (c) => c.ifRefused !== "texts put together", () => false).judged;
