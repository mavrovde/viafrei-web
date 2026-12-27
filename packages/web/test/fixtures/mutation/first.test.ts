/** A second file that comes by `rule.ts`: a judge that ran one file must still tell what the next one says. */
import { expect, it } from "vitest";
import { countDown } from "./rule.js";

it("counts nothing down to nothing", () => expect(countDown(0)).toBe(0));
