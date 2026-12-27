/** What one render needs beyond the part of the answer it shows: the language, what the answer says of itself, its age. */
import type { Lang } from "../site/pages.js";
import type { NowMeta } from "./answer-meta.js";

export type RenderContext = {
  readonly lang: Lang;
  readonly meta: NowMeta;
  /** How long the site's cache has held the answer, in seconds; every age grows by it. */
  readonly heldS: number;
};
