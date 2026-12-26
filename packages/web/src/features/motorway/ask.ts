/** The assistant block (`motorway-ask-t`): the connect button, the endpoint chip and the example questions, each with its source and the connect note. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { connectNoteLineHtml, endpointChipHtml } from "../../lib/connect-note.js";
import { fillHtml } from "../../shared/html.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { askExamples, type AskInput, type QA } from "./ask-examples.js";

/** How many example questions the block shows (today's page's `ASK_EXAMPLES`). */
export const ASK_EXAMPLES = 3;

/** One example: the question, the answer, its source line (or the foot of its many sources), and the connect note. */
function exampleHtml(lang: Lang, x: QA, note: string): string {
  const c = BLOCKS_COPY[lang].mw.ask;
  const src = x.by === "" ? "" : `<p class="motorway__src">${fillHtml(c.source, { s: `<span lang="de">${x.by}</span>` })}</p>`;
  const foot = x.foot === undefined ? "" : `<div class="motorway__src">${x.foot}</div>`;
  return `<li><q class="pcard__q">${x.q}</q><p class="motorway__answer">${x.a}</p>${src}${foot}${note}</li>`;
}

/** The block, after the information: the invitation, the connect button, the endpoint chip and the examples. */
export function askHtml(lang: Lang, i: AskInput, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ask;
  const qa = askExamples(lang, i, now);
  const note = connectNoteLineHtml(lang, "motorway");
  const examples =
    qa.length === 0
      ? ""
      : `<h3 class="motorway__h motorway__subhead">${esc(c.example)}</h3><ul class="motorway__examples">${qa.map((x) => exampleHtml(lang, x, note)).join("")}</ul>`;
  return (
    `<aside class="motorway__ask" aria-labelledby="motorway-ask-t"><h2 class="motorway__h2" id="motorway-ask-t">${esc(c.head)}</h2>` +
    `<p>${esc(c.invite)}</p>` +
    `<p class="motorway__connect"><a class="btn btn--primary btn--sm" href="${esc(pathFor("connect", lang))}">${esc(c.how)}</a></p>` +
    `<p>${esc(c.address)}: ${endpointChipHtml(lang, "motorway")}</p>` +
    examples +
    `</aside>`
  );
}
