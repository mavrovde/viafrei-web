/** The assistant block (`motorway-ask-t`): the connect button, the endpoint chip and the example questions, each with its source and the connect note. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { connectNoteLineHtml, endpointChipHtml } from "../../lib/connect-note.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { askExamples, type AskInput, type QA } from "./ask-examples.js";

/** One example: the question, the answer, its credits and the connect note. */
function exampleHtml(x: QA, note: string): string {
  return `<li><q class="pcard__q">${x.q}</q><p class="motorway__answer">${x.a}</p>${x.by}${note}</li>`;
}

/** The block, after the information: the invitation, the connect button, the endpoint chip and the examples. */
export function askHtml(lang: Lang, i: AskInput, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ask;
  const qa = askExamples(lang, i, now);
  const note = connectNoteLineHtml(lang, "motorway", qa.length);
  const examples =
    qa.length === 0
      ? ""
      : `<h3 class="motorway__h motorway__subhead">${esc(c.example)}</h3><ul class="motorway__examples">${qa.map((x) => exampleHtml(x, note)).join("")}</ul>`;
  return (
    `<aside class="motorway__ask" aria-labelledby="motorway-ask-t"><h2 class="motorway__h2" id="motorway-ask-t">${esc(c.head)}</h2>` +
    `<p>${esc(c.invite)}</p>` +
    `<p class="motorway__connect"><a class="btn btn--primary btn--sm" href="${esc(pathFor("connect", lang))}">${esc(c.how)}</a></p>` +
    `<p>${esc(c.address)}: ${endpointChipHtml(lang, "motorway")}</p>` +
    examples +
    `</aside>`
  );
}
