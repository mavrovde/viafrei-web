/** A second file that comes by `rule.ts`: a judge that ran one file must still tell what the next one says. */
import { expect, it } from "vitest";
import text from "./rule.ts?raw";
import { countDown } from "./rule.js";

it("counts nothing down to nothing", () => expect(countDown(0)).toBe(0));
// the styles read modules as text: no mutant's switch stands in it
it("read as text it is the text that was written", () => expect(text).toContain("while (left > 0) left -= 1;"));
