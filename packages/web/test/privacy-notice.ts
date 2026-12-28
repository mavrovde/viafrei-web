/**
 * The privacy notice for the tests that hold its words against the code: `PRIVACY` is every sentence it can say, those
 * that exclude each other too (with and without a tag, with and without the motorway pages' position), as HTML in the
 * page's order; `noticeOf` is the notice a page prints for the facts given. The withdraw control stands as `{withdraw}`.
 */
import type { Identity } from "../src/lib/identity.js";
import { privacyConditions, privacyHtml, type PrivacyFacts } from "../src/legal/privacy.js";

const ID: Identity = {
  name: "Erika Mustermann", street: "Musterweg 1", city: "12345 Musterstadt", addressPending: false, email: "kontakt@example.org",
  phone: "+49 30 000000", vatId: undefined, authority: "die Behörde", contactEmail: "kontakt@example.org",
};
const FACTS: PrivacyFacts = { lang: "de", id: ID, imprintHref: "/impressum", analytics: true, clarity: true, motorwayAround: true };

export const noticeOf = (facts: Partial<Omit<PrivacyFacts, "id">> & { readonly id?: Partial<Identity> } = {}): string =>
  privacyHtml({ ...FACTS, ...facts, id: { ...ID, ...facts.id } }).join("{withdraw}");

const EVERY = Object.fromEntries(Object.keys(privacyConditions(FACTS)).map((k) => [k, true]));
export const PRIVACY = privacyHtml(FACTS, EVERY).join("{withdraw}");
