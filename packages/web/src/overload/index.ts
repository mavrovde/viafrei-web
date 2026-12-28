/** What this process measures of how busy the server is, asked before a page that reads the database is started. */
import { siteApiLimiter } from "../api/cache.js";
import { readEnv } from "../lib/env.js";
import { type Busy, createBusy, createLoopDelay } from "./busy.js";
import { createPressure } from "./pressure.js";

function createWatch(): () => Promise<Busy | null> {
  const judge = createBusy();
  const loop = createLoopDelay();
  const api = createPressure({ baseUrl: readEnv().apiUrl });
  return async () => {
    const apiMs = await api.waitMs();
    const { waitMs: queueMs, readMs } = siteApiLimiter().load();
    return judge({ loopMs: loop.delayMs(), queueMs, apiMs, readMs });
  };
}

let watch: (() => Promise<Busy | null>) | undefined;
/** Why no page can be started now, null while there is room: the same answer for everybody who asks at this moment. */
export const busyNow = (): Promise<Busy | null> => (watch ??= createWatch())();
