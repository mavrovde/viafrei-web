/**
 * The bar's suggestions from our own gazetteer, POSTed: what is typed never enters an address. #1112: their count goes
 * to their own status line; the list is no live region, so it and `place-live` never speak each other's text.
 */
import { isSuggestions } from "./answer.js";
import { byId, post, setText, tell, type Island } from "./page.js";
import { fillIn } from "./words.js";

/** The query a text in the field stands for: "" for one too short, or too long, to ask. */
export const queryFor = (typed: string): string => {
  const q = typed.trim();
  return q.length < 2 || q.length > 80 ? "" : q;
};

export const wireSuggestions = (i: Island, field: HTMLInputElement | null): void => {
  const list = byId(i, "place-hresults");
  if (!field || !list) return;
  const status = byId(i, "place-hstatus");
  let timer = 0;
  let asked = "";
  const put = (html: string): number => {
    list.innerHTML = html;
    return list.querySelectorAll("a.place-opt").length;
  };
  const ask = async (): Promise<void> => {
    const q = queryFor(field.value);
    if (!q || q === asked) return;
    asked = q;
    try {
      const res = await post(i, "/fragment/suggest", JSON.stringify({ q, lang: i.cfg_.lang }));
      const html = res.status === 200 ? await res.text() : "";
      // an answer to an older text shows nothing
      if (q !== asked) return;
      const ok = isSuggestions(html);
      const n = put(ok ? html : "");
      setText(status, ok ? fillIn(i.words_.found, "n", String(n)) : "");
      tell(i, "vf:suggested", { n });
    } catch {
      /* no answer: the list stays as it is */
    }
  };
  field.addEventListener("input", () => {
    i.w_.clearTimeout(timer);
    // #1158: a field emptied (or under two letters) closes its suggestions: they open over the recent places below it
    if (field.value.trim().length < 2) {
      asked = "";
      put("");
      setText(status, "");
    } else timer = i.w_.setTimeout(() => void ask(), i.cfg_.suggestMs);
  });
};
