import { seated, snapshot } from "../../domain/entities/__tests__/plan.fixture.js";
import { planDifferences } from "../plan-differences.js";

const NOTHING = {
  vacated: [],
  seated: [],
  removedTables: [],
  changedTables: [],
  addedTables: [],
  leftParties: [],
  joinedParties: [],
  removedParties: [],
  relockedParties: [],
  addedParties: [],
};

describe("ce qui sépare deux états d'un plan", () => {
  it("rien, quand rien n'a changé", () => {
    const plan = snapshot({ assignments: seated({ a1: "t7#1" }) });
    expect(planDifferences(plan, plan)).toEqual(NOTHING);
  });

  it("un convive qui change de chaise quitte l'ancienne et prend la neuve", () => {
    const before = snapshot({ assignments: seated({ a1: "t7#1", b1: "t7#2" }) });
    const after = snapshot({ assignments: seated({ a1: "t7#2", b1: "t7#1" }) });
    expect(planDifferences(before, after)).toEqual({
      ...NOTHING,
      vacated: before.assignments,
      seated: after.assignments,
    });
  });

  it("deux tablées qui fusionnent : la seconde part, ses réservations rejoignent la première", () => {
    const first = { id: "p1", locked: false, bookingRefs: ["a", "b"] };
    const second = { id: "p2", locked: true, bookingRefs: ["c", "d"] };
    const merged = { id: "p1", locked: true, bookingRefs: ["a", "b", "c", "d"] };
    const changes = planDifferences(
      snapshot({ parties: [first, second] }),
      snapshot({ parties: [merged] }),
    );
    expect(changes.removedParties).toEqual([second]);
    expect(changes.relockedParties).toEqual([merged]);
    expect(changes.joinedParties).toEqual([
      { partyId: "p1", bookingRef: "c" },
      { partyId: "p1", bookingRef: "d" },
    ]);
    expect(changes.leftParties.map(({ bookingRef }) => bookingRef)).toEqual(["c", "d"]);
  });

  it("les tables ajoutées, retirées et redessinées", () => {
    const [seven, eight, nine] = snapshot().tables;
    if (seven === undefined || eight === undefined || nine === undefined) {
      throw new RangeError("la fixture a trois tables");
    }
    const grown = { ...eight, seats: 6 };
    const changes = planDifferences(
      snapshot({ tables: [seven, eight] }),
      snapshot({ tables: [grown, nine] }),
    );
    expect(changes).toEqual({
      ...NOTHING,
      removedTables: [seven],
      changedTables: [grown],
      addedTables: [nine],
    });
  });
});
