/** scripts/check-docs.mjs on made-up documents: what is right passes, and each planted fault is found. CI runs it on the real ones. */
import { describe, expect, it } from "vitest";

const script = "../scripts/check-docs.mjs";
const { judgeDocs } = (await import(script)) as { judgeDocs: (files: Map<string, string>, scripts: string[]) => string[] };

const files = (readme: string): Map<string, string> =>
  new Map([
    ["README.md", readme],
    ["guide/a.md", "# One `two`\n\n# Same\n\n# Same\n\n`src/x.ts` and `b.ts`"],
    ["guide/src/x.ts", ""],
    ["src/y.ts", ""],
  ]);
const judge = (readme: string): string[] => judgeDocs(files(readme), ["lint"]);

describe("the check of the documents", () => {
  it("passes links, headings, files, scripts and public projects that exist", () => {
    expect(
      judge("# Here\n[a](guide/a.md) [b](guide/a.md#one-two) [c](guide/a.md#same-1) [d](#here) [e](guide) `src/y.ts` `src/` `src/dist/z.js` `/v1/x` `npm run lint` [f](https://github.com/mavrovde/viafrei-api/issues) [g](guide/a.md \"A\") <a href=\"guide/a.md#one-two\">h</a> `node src/y.ts --all` viafrei-api#1 mavrovde/viafrei-web\n```sh\ncat src/none.ts\nbash src/y.ts\n```"),
    ).toEqual([]);
  });

  it.each([
    ["[x](guide/none.md)", "no file for the link guide/none.md"],
    ["[x](guide/a.md#none)", "no heading for the link guide/a.md#none"],
    ["[x](#none)", "no heading for the link #none"],
    ['[x](guide/none.md "none")', "no file for the link guide/none.md"],
    ['<a href="guide/none.md">x</a>', "no file for the link guide/none.md"],
    ["[x]: guide/none.md", "no file for the link guide/none.md"],
    ["`src/none.ts`", "no file src/none.ts"],
    ["`bash src/none.sh --all`", "no script src/none.sh"],
    ["```sh\nx=1 ./src/none.sh\n```", "no script src/none.sh"],
    ["`npm run none`", "no script none"],
    ["[x](https://github.com/mavrovde/none)", "a project that is not public: none"],
    ["See https://github.com/mavrovde/none/issues.", "a project that is not public: none"],
    ["See mavrovde/none#1.", "a project that is not public: none"],
    ["See viafrei-none.", "a project that is not public: viafrei-none"],
    ["See viafrei#1.", "a project that is not public: viafrei"],
  ])("finds %s", (planted, fault) => {
    expect(judge(planted)).toEqual([`README.md: ${fault}`]);
  });

  it("keeps the variation sign of an emoji in an anchor, as GitHub does, and reads an encoded one", () => {
    expect(judge("# ⚖️ Data\n[a](#%EF%B8%8F-data) [b](#\uFE0F-data)")).toEqual([]);
    expect(judge("# ⚖️ Data\n[a](#-data)")).toEqual(["README.md: no heading for the link #-data"]);
  });

  it("reads the names in a changelog, not its links", () => {
    expect(judgeDocs(files("").set("CHANGELOG.md", "[x](none.md) viafrei-none"), [])).toEqual(["CHANGELOG.md: a project that is not public: viafrei-none"]);
  });
});
