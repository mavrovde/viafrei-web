# What runs at night

What is heavy runs once a night, on `main`, and nowhere else: no pull request, no release, no tag and no push runs it.
Heavy are every page in the browser, every picture, the page weight, the latency, Lighthouse, the scan of the running
container (DAST) and the mutants. A pull request runs the unit tests, the linters, the site gates and the image checks;
a release runs the browser for [the pages it touches](RELEASING.md#the-pages-before-a-release).

| Workflow | Starts (Berlin) | Parts | Machines | About |
|---|---|---|---|---|
| `mutation-nightly.yml` | 04:07 | `mutants`: every mutant of the modules that decide what is shown; `catalogues`: the catalogue parity mutants | 9 | 10 min |
| `pages-nightly.yml` | 04:27 | `browser`: every browser test; `pictures`: every page against its baseline; `weight`: page weight and latency; `lighthouse`; `scan`: DAST | 14 | 10 min |

GitHub may start a scheduled run up to 45 minutes late. The account's 20 jobs are shared by several repositories, whose
nights follow one another: viafrei-database 00:37, viafrei-mcp 02:47, this one, viafrei-api 05:17.

## One mechanism

`scripts/night.sh` decides for both (`scripts/night.test.sh`):

- **Nothing new, nothing run.** A night is left out, and counts as green, when the newest run passed and judged every
  part on this very commit.
- **A part that was cut** by its time limit, or whose machine broke, says nothing about the code. The night repeats it
  once by itself, in a run of its own. When that is green, the night is green. A night somebody cancelled by hand is not
  repeated by itself.
- **A red night** opens one issue, "The night is red: …", or comments it while it is open. The next green run closes it.
- **A release goes out when it is ready; the nights are its insurance.** It waits for no night. Only a fault a night found
  stops it, because a known fault is not ready: repair it on `main`, repeat the red parts there, and release then. That
  holds until a later run is green, however old the finding is and whatever was cut or cancelled since.
- **Everything else is a notice** in the summary of the release's job, and the release goes on: a night that never ran,
  is still running, was cut, was cancelled or lost its machine, a check that could not be made (Lighthouse without a score, a scan without
  a report: exit 2, after one repeat), a last green night older than 48 hours, an answer GitHub
  does not give.

```sh
gh workflow run pages-nightly.yml --ref main                     # a whole night by hand
gh workflow run pages-nightly.yml --ref main -f repeat=<run id>  # the red parts of that run, on main as it is now
```

A finding is not repeated away: on the commit it was made on, its repeat is refused, and only what was cut may be repeated
there. A whole night by hand, and GitHub's own "Re-run", judge anew on any commit and are not refused. Only the newest
run on `main` is repeated, within 48 hours; else start a whole night.

A green night speaks for the commit it ran on. A release may hold changes that no night has seen yet; the next night
judges them, and what it finds then stops the release after.

## A picture that was meant to change

It makes the night red as a mistake would, until its new baseline is on `main`. So record the pictures in the pull request
that changes the page ([Visual baselines](RELEASING.md#visual-baselines)). A change of the header, the footer or a global
style changes every page: record `all`.
