/**
 * The site's server clock, with a frozen instant for test builds only (2.6.60 cut).
 *
 * The visual gate freezes the browser's clock at the fixture's instant, but the server rendered the connect page
 * at the real one. `connectExamples(now)` drops a card past its stated end, so the connect shots changed on their
 * own on the day a card expired (Kiel, 2026-11-27): a baseline was a statement about the calendar.
 *
 * The seam has two locks.
 * - BUILD: `__VF_TEST_CLOCK__` is replaced by the bundler. It is `true` only in a build made with `VF_TEST_BUILD=1`
 *   (the root `npm run web:build`, which the browser suites, Lighthouse and the visual gate run on). The image
 *   builds with `npm run build -w @viafrei/web` (Dockerfile) and gets `false`, so the branch is dead code there.
 *   `test/clock.test.ts` holds that the Dockerfile never sets the flag.
 * - RUN: even in a test build, only `VF_FROZEN_NOW` (an ISO instant) freezes the clock. An unreadable value
 *   throws and never falls back silently.
 */
declare const __VF_TEST_CLOCK__: boolean | undefined;

/** The variable a test build reads its frozen instant from. */
export const FROZEN_NOW_ENV = "VF_FROZEN_NOW";
/** The build-time variable that compiles the seam in (astro.config.mjs). */
export const TEST_BUILD_ENV = "VF_TEST_BUILD";

/** True only when the bundle was built with the seam (`VF_TEST_BUILD=1`); unbundled code (a unit test) reads a global. */
export function testClockBuilt(): boolean {
  return typeof __VF_TEST_CLOCK__ !== "undefined" && __VF_TEST_CLOCK__ === true;
}

/** Now, for a server render: the real clock, or a test build's frozen instant. */
export function siteNow(env: Readonly<Record<string, string | undefined>> = process.env): Date {
  if (!testClockBuilt()) return new Date();
  const raw = env[FROZEN_NOW_ENV];
  if (raw === undefined || raw === "") return new Date();
  const at = Date.parse(raw);
  if (!Number.isFinite(at)) throw new Error(`${FROZEN_NOW_ENV} is not an instant: the test build's clock cannot be frozen`);
  return new Date(at);
}
