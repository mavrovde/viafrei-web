/** A Land page as its address resolves, its cards awaited: the tests read the page whole. */
import { resolveStatePage } from "../src/features/state/resolve.js";

type Args = Parameters<typeof resolveStatePage>;

export async function statePageOf(...args: Args) {
  const a = await resolveStatePage(...args);
  return a.state === "current" ? { ...a, html: await a.html } : a;
}
