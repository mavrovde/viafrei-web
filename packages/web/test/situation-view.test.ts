/** What an entry says of a situation's junctions and parties, decided before it is printed (`features/situation/`). SYNTHETIC names. */
import { describe, expect, it } from "vitest";
import { partiesOf } from "../src/features/situation/entry.js";
import type { Situation } from "../src/features/situation/situation.js";
import { endsOf } from "../src/features/situation/where.js";

type Position = NonNullable<Situation["position"]>;
const said = (o: Partial<Position>): readonly [readonly string[], boolean] => {
  const { ends, numbered } = endsOf({ junctionFrom: null, junctionTo: null, ...o });
  return [ends.map((x) => x.name), numbered];
};

describe("the junctions of a situation", () => {
  it("are two, or the one the answer names, or none", () => {
    expect(said({ junctionFrom: "Eins", junctionTo: "Zwei" })[0]).toEqual(["Eins", "Zwei"]);
    expect(said({ junctionFrom: "Eins", junctionTo: "Eins" })[0]).toEqual(["Eins"]);
    expect(said({ junctionTo: "Zwei" })[0]).toEqual(["Zwei"]);
    expect([said({})[0], endsOf(null).ends, endsOf({} as Position).ends]).toEqual([[], [], []]);
  });
  it("say their numbers unless both are the same", () => {
    const at = (a: string | null, b: string | null): boolean => said({ junctionFrom: "Eins", junctionTo: "Zwei", junctionFromNumber: a, junctionToNumber: b })[1];
    expect([at("1", "2"), at("1", "1"), at(null, null), at("1", null)]).toEqual([true, false, true, true]);
  });
});

describe("the parties of a roadwork", () => {
  it("are public bodies and companies alone, by role, each name once", () => {
    const works = [
      { role: "contractor", name: "Bau GmbH", kind: "company" },
      { role: "client", name: "Stadt Eins", kind: "public" },
      { role: "client", name: " Stadt Eins ", kind: "public" },
      { role: "client", name: "Erika Beispiel", kind: "person" },
      { role: "neighbour", name: "Werk Zwei", kind: "company" },
    ];
    expect(partiesOf({ works })).toEqual([{ role: "client", names: ["Stadt Eins"] }, { role: "contractor", names: ["Bau GmbH"] }]);
    expect(partiesOf({})).toEqual([]);
  });
});
