/** What this process measures of how busy the server is, asked before a page that reads the database is started. */
import { siteApiLimiter } from "../api/cache.js";
import { type Busy, createBusy, createLoopDelay } from "./busy.js";

function createWatch(): () => Busy | null {
  const judge = createBusy();
  const loop = createLoopDelay();
  return () => judge({ loopMs: loop.delayMs(), ...siteApiLimiter().load() });
}

let watch: (() => Busy | null) | undefined;
/** Why no page can be started now, null while there is room: the same answer for everybody who asks at this moment. */
export const busyNow = (): Busy | null => (watch ??= createWatch())();
