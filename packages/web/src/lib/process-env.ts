/**
 * The one door to the process's environment. A module that is told something from outside takes an {@link Env} and
 * defaults to this one, so a test hands it a plain object; no other file names `process.env` (`test/process-env.test.ts`).
 * Numbers with a range are settings (`lib/settings.ts`), what the process as a whole is told is `lib/env.ts`.
 */
export type Env = Readonly<Record<string, string | undefined>>;

/** The process's environment as it stands now; empty where there is no process (a browser). */
export const processEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};
