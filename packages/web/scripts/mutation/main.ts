/**
 * The mutation check: do the tests notice a wrong decision? Every mutant (`mutants.ts`) of the modules that decide what
 * is shown (`scope.ts`) must make a test fail. One that lives is named with its file, line and change, and the run is
 * red: it wants a test of the behaviour, or its reason in `equivalent.json` when no test could tell it from the source.
 *
 *   npm run mutation                              every module of the scope
 *   npm run mutation -- src/api/cache/rule.ts …   these modules (also ones the scope does not hold yet)
 *   npm run mutation -- --since=<commit>          the scope's modules changed since then (a pull request)
 *   npm run mutation -- --shard=2/6               one of six parts of it (the night)
 *   npm run mutation -- src/api/trim.ts --tests=cache,trim
 *                                                 while tests are written: asks only the test files whose names hold one of
 *                                                 the words, so a mutant it names may be killed by another
 *
 *   … --quick                                     a first look at a new part: neither the slowest tests nor a loading for
 *                                                 a single mutant, so a whole run kills some of those it names
 *
 * MUTATION_WORKERS (1 to 32, else the processors less one): the test files judged at a time.
 * Exit 0: every mutant was killed. 1: one lived, or an entry of `equivalent.json` does not fit as often as it says. 2: could not judge.
 */
import { exitCodeOf, repository } from "./check.js";

// not waited out: a judge process that is being stopped would keep this one
process.exit(await exitCodeOf(process.argv.slice(2), repository((line) => process.stdout.write(`${line}\n`))));
