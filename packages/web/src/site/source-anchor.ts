/** The anchor of a source's legal entry (`source-entry.ts`) on the page that lists the sources. */
export const SOURCE_ANCHOR = "source-";
export const entryAnchor = (id: string): string => `${SOURCE_ANCHOR}${id.replace(/[^a-z0-9_-]/giu, "-")}`;
