import {
  INSIDER,
  OneEveningApplication,
  SESSION,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { booking, ENTRY, seated, snapshot } from "../../domain/entities/__tests__/plan.fixture.js";
import { SeatingPlan } from "../../domain/entities/seating-plan.js";
import { planView } from "../plan-view.js";

async function subject() {
  const found = await new OneEveningApplication().subject(SESSION.id, INSIDER);
  if (found === null) {
    throw new RangeError("la scène a une soirée");
  }
  return found;
}

describe("la vue du plan", () => {
  it("montre les places prises et libres, et compte ceux qui sont à table", async () => {
    const plan = SeatingPlan.rehydrate(
      snapshot({
        subject: SESSION,
        assignments: seated({ a1: "t7#2", mort: "t7#1" }),
        parties: [{ id: "p1", locked: true, bookingRefs: ["a", "b"] }],
      }),
      [booking("a", 2), booking("b", 1), booking("c", 4, ENTRY)],
    );
    const view = planView(plan, await subject(), { requests: [], celebrations: [] });
    expect(view).toMatchObject({ capacity: 16, guestCount: 3, seatedCount: 1, version: 5 });
    expect(view.tables[0]?.seatList).toEqual([
      { number: 1, guestRef: null },
      { number: 2, guestRef: "a1" },
      { number: 3, guestRef: null },
      { number: 4, guestRef: null },
    ]);
    expect(view.bookings.map(({ ref, partyId }) => [ref, partyId])).toEqual([
      ["a", "p1"],
      ["b", "p1"],
    ]);
    expect(view.bookings[0]?.guests).toEqual([
      {
        ref: "a1",
        name: "Convive a",
        categoryId: "dinner",
        seat: { tableId: "t7", seatNumber: 2 },
      },
      { ref: "a2", name: null, categoryId: "dinner", seat: null },
    ]);
    expect(view.parties).toEqual([
      { id: "p1", locked: true, bookingRefs: ["a", "b"], scattered: false },
    ]);
  });
});
