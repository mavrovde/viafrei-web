/**
 * The island's suite, a second time on `placeIsland` itself: `location.test.ts` runs the very text the page carries
 * (`new Function`, which coverage cannot see); with `VF_ISLAND_DIRECT` it calls the module's function with the run
 * configuration `islandScript` prints, so every path the suite walks is instrumented (SonarCloud's new-code coverage).
 */
(globalThis as { VF_ISLAND_DIRECT?: boolean }).VF_ISLAND_DIRECT = true;
await import("./location.test.js");
