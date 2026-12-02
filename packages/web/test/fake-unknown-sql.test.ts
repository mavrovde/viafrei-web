/**
 * The fixture's fakes refuse a statement they do not know (2.6.33, after the 2.6.32 place-cards golden scare): an
 * unknown text is a failed read naming the fake and the statement's first line, and the digest that was asked it fails
 * its `close()`, listing it. A statement the fixture answers with no rows on purpose is in its fake's `…_EMPTY` set.
 */
import { afterEach, describe, expect, it } from "vitest";
import { FEED_VERSIONS_SQL } from "../../../.pinned/app/packages/digest/dist/src/queries/versioned-cache.js";
import { STATION_OSM_DECIDED_SQL } from "../../../.pinned/app/packages/digest/dist/src/queries/station-page.sql.js";
import { JAM_TICKS_SQL } from "../../../.pinned/app/packages/ingest/dist/analysis/jam-detail.js";
import { FAKE_DATABASES, UnknownStatementError, askedUnknownStatements, firstLineOf, startRealDigest } from "../e2e/real-digest.js";

const UNKNOWN = "select 'a statement no fixture knows' as x\n  from nowhere where $1::int = 1";

let open: Awaited<ReturnType<typeof startRealDigest>> | undefined;
afterEach(async () => {
  await open?.close().catch(() => undefined);
  open = undefined;
});

describe("the fixture's fakes answer only the statements they know", () => {
  it("every fake rejects an unknown statement, naming itself and the statement's first line", async () => {
    open = await startRealDigest();
    for (const [name, db] of Object.entries(FAKE_DATABASES)) {
      const read = db.query(UNKNOWN, [1]);
      await expect(read, name).rejects.toBeInstanceOf(UnknownStatementError);
      await expect(db.query(UNKNOWN, [1]), name).rejects.toThrow(`does not answer the statement: ${firstLineOf(UNKNOWN)}`);
    }
    expect(firstLineOf(UNKNOWN)).toBe("select 'a statement no fixture knows' as x");
    expect(askedUnknownStatements()).toHaveLength(8);
  });

  it("the digest that was asked an unknown statement fails its close, listing it; a fresh start begins clean", async () => {
    open = await startRealDigest();
    await FAKE_DATABASES.place.query(UNKNOWN, [1]).catch(() => undefined);
    const d = open;
    open = undefined;
    await expect(d.close()).rejects.toThrow(/the fixture was asked statements it does not know:\nPLACE_DB does not answer the statement: select 'a statement no fixture knows' as x/);
    open = await startRealDigest();
    expect(askedUnknownStatements()).toEqual([]);
    await expect(open.close()).resolves.toBeUndefined();
    open = undefined;
  });

  it("a statement registered as known and empty answers no rows, and is no unknown", async () => {
    open = await startRealDigest();
    await expect(FAKE_DATABASES.place.query(FEED_VERSIONS_SQL, [])).resolves.toEqual({ rows: [] });
    await expect(FAKE_DATABASES.station.query(STATION_OSM_DECIDED_SQL, [])).resolves.toMatchObject({ rows: [] });
    await expect(FAKE_DATABASES.motorway.query(JAM_TICKS_SQL, [])).resolves.toEqual({ rows: [] });
    expect(askedUnknownStatements()).toEqual([]);
  });
});
