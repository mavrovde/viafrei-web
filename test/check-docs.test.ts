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
      judge("# Here\n[a](guide/a.md) [b](guide/a.md#one-two) [c](guide/a.md#same-1) [d](#here) [e](guide) `src/y.ts` `src/` `src/dist/z.js` `/v1/x` `npm run lint` [f](https://github.com/mavrovde/viafrei-api/issues)\n```sh\ncat src/none.ts\n```"),
    ).toEqual([]);
  });

  it.each([
    ["[x](guide/none.md)", "no file for the link guide/none.md"],
    ["[x](guide/a.md#none)", "no heading for the link guide/a.md#none"],
    ["[x](#none)", "no heading for the link #none"],
    ["`src/none.ts`", "no file src/none.ts"],
    ["`npm run none`", "no script none"],
    ["[x](https://github.com/mavrovde/none)", "a link to a project that is not public: none"],
  ])("finds %s", (planted, fault) => {
    expect(judge(planted)).toEqual([`README.md: ${fault}`]);
  });
});
