import {
  booking,
  DINNER,
  seated,
  snapshot,
} from "../../../plan/domain/entities/__tests__/plan.fixture.js";
import { answered } from "../../../service/domain/__tests__/service.fixture.js";
import { carriedPlan } from "../carried-plan.js";
import { carriedAnswers } from "../carried-service.js";

const LATER = { type: "session", id: "s2" };
const SOURCE = snapshot({
  seatedCategoryIds: [DINNER, "gone"],
  servesMeal: true,
  guestDeadlineHours: 24,
  assignments: seated({ a1: "t7#2", a2: "t7#3", mort: "t8#1" }),
  parties: [
    { id: "p1", locked: true, bookingRefs: ["a", "b"] },
    { id: "p2", locked: false, bookingRefs: ["a9", "b9"] },
  ],
});

function ids(): () => string {
  let count = 0;
  return () => `new${String((count += 1))}`;
}

/** Le même billet, réémis : `a1` devient `n-a1`. */
const reissued = (ref: string, count: number) => {
  const { guests, ...rest } = booking(ref, count);
  return { ...rest, guests: guests.map((guest) => ({ ...guest, ref: `n-${guest.ref}` })) };
};

const RESCHEDULED = {
  subject: LATER,
  categoryIds: [DINNER],
  live: [reissued("a", 2), reissued("b", 1)],
  replacements: new Map([
    ["a1", "n-a1"],
    ["a2", "n-a2"],
    ["b1", "n-b1"],
  ]),
};

describe("reprendre un plan", () => {
  it("d'un report : tables, réglages, tablées, verrous et places suivent les remplaçants", () => {
    const plan = carriedPlan(SOURCE, RESCHEDULED, ids());
    expect(plan.toPersistence()).toMatchObject({
      subject: LATER,
      seatedCategoryIds: [DINNER],
      servesMeal: true,
      guestDeadlineHours: 24,
      version: 1,
      assignments: [
        { guestRef: "n-a1", tableId: "new1", seatNumber: 2 },
        { guestRef: "n-a2", tableId: "new1", seatNumber: 3 },
      ],
      parties: [{ locked: true, bookingRefs: ["a", "b"] }],
    });
    expect(plan.tables.map(({ id, number }) => [id, number])).toEqual([
      ["new1", 7],
      ["new2", 8],
      ["new3", 9],
    ]);
  });

  it("d'une autre date : les tables, leur mise en place et les réglages seulement", () => {
    const plan = carriedPlan(SOURCE, { ...RESCHEDULED, replacements: null }, ids());
    expect(plan.toPersistence()).toMatchObject({ assignments: [], parties: [], servesMeal: true });
    expect(plan.floor.spaces).toMatchObject([{ roomId: "r1", setupId: "dinner" }]);
    expect(plan.tables).toHaveLength(3);
  });

  /** 🔴 Donner à Paul les allergies de Marie serait pire que de les perdre. */
  it("une réponse suit la même personne, jamais celle qui a pris son billet depuis", () => {
    const [first] = RESCHEDULED.live;
    const live = [
      {
        ...reissued("a", 2),
        guests: (first?.guests ?? []).map((guest) =>
          guest.ref === "n-a2" ? { ...guest, personRev: 1 } : guest,
        ),
      },
    ];
    const carried = carriedAnswers([answered("a1"), answered("a2"), answered("mort")], {
      ...RESCHEDULED,
      live,
    });
    expect(carried.map((answer) => answer.toPersistence())).toMatchObject([
      { subject: LATER, guestRef: "n-a1", personRev: 0 },
    ]);
  });
});
