import { TableNumberTakenError } from "../../../../shared/domain/layout-errors.js";
import { table } from "../../../../shared/domain/__tests__/tables.fixture.js";
import type { SeatingBooking } from "../../../../channels/subjects/index.js";
import {
  BookingNotSeatedHereError,
  GuestNotSeatedHereError,
  InvalidGuestDeadlineError,
  LockedPartyError,
  SeatingTableNotFoundError,
  UnknownSeatedCategoryError,
  UnknownSeatError,
} from "../../errors/plan-errors.js";
import { SeatingPlan, type PlanSnapshot } from "../seating-plan.js";
import { booking, DINNER, ENTRY, seated, snapshot, SPACE, SUBJECT } from "./plan.fixture.js";

const load = (live: readonly SeatingBooking[], over: Partial<PlanSnapshot> = {}) =>
  SeatingPlan.rehydrate(snapshot(over), live);

/** Qui est assis où, écrit comme la fixture. */
const seatsOf = (plan: SeatingPlan) =>
  Object.fromEntries(
    plan
      .toPersistence()
      .assignments.map((a) => [a.guestRef, `${a.tableId}#${String(a.seatNumber)}`]),
  );
const versionOf = (plan: SeatingPlan) => plan.toPersistence().version;

describe("ouvrir un plan", () => {
  const opening = {
    subject: SUBJECT,
    space: {
      ...SPACE,
      doors: [
        {
          name: "Entrée",
          wall: "top",
          atCm: 500,
          widthCm: 90,
          flipped: false,
          emergency: false,
        } as const,
      ],
    },
    tables: [{ id: "t1", ...table() }],
    seatedCategoryIds: [DINNER],
  };

  it("copie les tables et les portes, personne d'assis, 48 heures de délai", () => {
    expect(SeatingPlan.open(opening, [DINNER, ENTRY]).toPersistence()).toMatchObject({
      spaces: [{ number: 1, xCm: 0, yCm: 0, ...opening.space }],
      tables: opening.tables,
      seatedCategoryIds: [DINNER],
      servesMeal: false,
      guestDeadlineHours: 48,
      assignments: [],
      parties: [],
      version: 1,
    });
  });

  it("refuse un tarif d'une autre soirée", () => {
    expect(() => SeatingPlan.open(opening, [ENTRY])).toThrow(UnknownSeatedCategoryError);
  });
});

describe("les vivants seulement", () => {
  it("un billet annulé a quitté sa chaise, le reste ne bouge pas", () => {
    const plan = load([booking("a", 1)], { assignments: seated({ a1: "t7#1", a2: "t7#2" }) });
    expect(seatsOf(plan)).toEqual({ a1: "t7#1" });
    expect(versionOf(plan)).toBe(5);
  });

  it("une réservation partie quitte sa tablée, qui disparaît à une seule", () => {
    const parties = [{ id: "p1", locked: true, bookingRefs: ["a", "b", "gone"] }];
    expect(load([booking("a", 1), booking("b", 1)], { parties }).partyOf("a")).toMatchObject({
      bookingRefs: ["a", "b"],
      locked: true,
    });
    expect(load([booking("a", 1)], { parties }).partyOf("a")).toBeNull();
  });

  it("ne connaît pas une réservation sans aucun billet à table", () => {
    const plan = load([booking("a", 2, ENTRY)]);
    expect(plan.roster.bookings).toEqual([]);
    expect(() => plan.placeBookings(["a"], ["t7"])).toThrow(BookingNotSeatedHereError);
  });
});

describe("régler le plan", () => {
  const settings = { seatedCategoryIds: [DINNER], servesMeal: true, guestDeadlineHours: 24 };

  it("une catégorie qui ne s'assoit plus rend ses places", () => {
    const plan = load([booking("a", 1), booking("b", 1, ENTRY)], {
      seatedCategoryIds: [DINNER, ENTRY],
      assignments: seated({ a1: "t7#1", b1: "t7#2" }),
    });
    expect(plan.configure(settings, [DINNER, ENTRY])).toBe(true);
    expect(seatsOf(plan)).toEqual({ a1: "t7#1" });
    expect(versionOf(plan)).toBe(6);
    expect(plan.configure(settings, [DINNER, ENTRY])).toBe(false);
  });

  it("garde un tarif retenu que la soirée ne propose plus, refuse un inconnu", () => {
    const plan = load([]);
    expect(plan.configure(settings, [])).toBe(true);
    expect(() =>
      plan.configure({ ...settings, seatedCategoryIds: ["ailleurs"] }, [DINNER]),
    ).toThrow(UnknownSeatedCategoryError);
  });

  it.each([-1, 721, 1.5])("refuse un délai de %d heures", (guestDeadlineHours) => {
    expect(() => load([]).configure({ ...settings, guestDeadlineHours }, [DINNER])).toThrow(
      InvalidGuestDeadlineError,
    );
  });
});

describe("les tables du plan", () => {
  const occupied = () =>
    load([booking("a", 2)], { assignments: seated({ a1: "t7#1", a2: "t7#4" }) });

  it("ajoute une table, au numéro libre seulement", () => {
    const plan = load([]);
    plan.addTable("t10", table({ number: 10 }));
    expect(plan.tables.map(({ number }) => number)).toEqual([7, 8, 9, 10]);
    expect(() => {
      plan.addTable("t11", table({ number: 10 }));
    }).toThrow(TableNumberTakenError);
  });

  it("renumérote sans se heurter à elle-même, mais pas sur une autre", () => {
    const plan = load([]);
    expect(plan.changeTable("t7", table({ number: 7, seats: 4 }))).toBe(false);
    expect(plan.changeTable("t7", table({ number: 7, seats: 5 }))).toBe(true);
    expect(() => plan.changeTable("t7", table({ number: 8 }))).toThrow(TableNumberTakenError);
    expect(() => plan.changeTable("absente", table())).toThrow(SeatingTableNotFoundError);
  });

  it("réduire une table occupée refuse et nomme ceux des places retirées", () => {
    const plan = occupied();
    expect(() => plan.changeTable("t7", table({ number: 7, seats: 3 }))).toThrow(
      "La table 7 est occupée. Déplacez d'abord : un invité de Famille a.",
    );
    expect(plan.tables[0]?.seats).toBe(4);
    expect(versionOf(plan)).toBe(5);
  });

  it("retirer une table occupée refuse et nomme tout le monde ; vide, elle part", () => {
    const plan = occupied();
    expect(() => plan.removeTable("t7")).toThrow(/Convive a et un invité de Famille a\./u);
    expect(plan.removeTable("t8").number).toBe(8);
    expect(() => plan.removeTable("t8")).toThrow(SeatingTableNotFoundError);
  });
});

describe("placer des réservations", () => {
  it("à des places voisines, quitte à passer par la première", () => {
    const plan = load([booking("a", 2), booking("b", 2)], {
      assignments: seated({ b1: "t7#2", b2: "t7#3" }),
    });
    expect(plan.placeBookings(["a"], ["t7"])).toEqual({
      bookingCount: 1,
      guestCount: 2,
      tableNumbers: [7],
    });
    expect(seatsOf(plan)).toMatchObject({ a1: "t7#4", a2: "t7#1" });
  });

  it("pas assez de places : le refus dit combien et où, rien ne bouge", () => {
    const plan = load([booking("a", 6), booking("b", 9), booking("c", 5)], {
      assignments: seated({ a1: "t9#1" }),
    });
    expect(() => plan.placeBookings(["a"], ["t7"])).toThrow("Il manque 2 places à la table 7.");
    expect(() => plan.placeBookings(["b"], ["t7", "t8"])).toThrow(
      "Il manque 1 place aux tables 7 et 8.",
    );
    expect(() => plan.placeBookings(["a", "b", "c"], ["t7", "t8", "t9"])).toThrow(
      "Il manque 4 places aux tables 7, 8 et 9.",
    );
    expect(seatsOf(plan)).toEqual({ a1: "t9#1" });
    expect(versionOf(plan)).toBe(5);
  });

  it("une table citée deux fois ne compte qu'une fois", () => {
    expect(() => load([booking("a", 5)]).placeBookings(["a"], ["t7", "t7"])).toThrow(
      "Il manque 1 place à la table 7.",
    );
  });

  it("les places de ceux qui bougent se libèrent avant le calcul", () => {
    const plan = load([booking("a", 4)], {
      assignments: seated({ a1: "t7#1", a2: "t7#3", a3: "t8#1", a4: "t8#2" }),
    });
    plan.placeBookings(["a"], ["t7"]);
    expect(seatsOf(plan)).toEqual({ a1: "t7#1", a2: "t7#2", a3: "t7#3", a4: "t7#4" });
  });

  it("refait à l'identique, il ne change rien", () => {
    const plan = load([booking("a", 3)]);
    plan.placeBookings(["a"], ["t7"]);
    expect(plan.placeBookings(["a"], ["t7"])).toBeNull();
    expect(versionOf(plan)).toBe(6);
  });

  it("emmène la tablée verrouillée entière, ou refuse pour elle entière", () => {
    const live = [booking("a", 3), booking("b", 3)];
    const party = { id: "p1", bookingRefs: ["a", "b"] };
    const locked = load(live, { parties: [{ ...party, locked: true }] });
    expect(() => locked.placeBookings(["a"], ["t7"])).toThrow("Il manque 2 places à la table 7.");
    expect(seatsOf(locked)).toEqual({});
    expect(locked.placeBookings(["a"], ["t7", "t8"])).toMatchObject({
      guestCount: 6,
      tableNumbers: [7, 8],
    });
    const open = load(live, { parties: [{ ...party, locked: false }] });
    expect(open.placeBookings(["a"], ["t7"])).toMatchObject({ guestCount: 3 });
  });
});

describe("déplacer un convive", () => {
  const plan = () =>
    load([booking("a", 2), booking("b", 1)], {
      assignments: seated({ a1: "t7#1", b1: "t7#2" }),
    });

  it("à la place demandée, ou à la première libre", () => {
    const moved = plan();
    expect(moved.moveGuest("a1", "t8", 3)).toEqual({ tableNumber: 8, seatNumber: 3 });
    expect(moved.moveGuest("a2", "t7", null)).toEqual({ tableNumber: 7, seatNumber: 1 });
    expect(moved.moveGuest("a2", "t7", null)).toBeNull();
    expect(moved.moveGuest("a1", "t8", 3)).toBeNull();
    expect(versionOf(moved)).toBe(7);
  });

  it("une place prise refuse et dit par qui", () => {
    expect(() => plan().moveGuest("a1", "t7", 2)).toThrow(
      "La place 2 de la table 7 est prise par Convive b.",
    );
  });

  it("refuse une place que la table n'a pas, un convive parti, une table pleine", () => {
    expect(() => plan().moveGuest("a1", "t7", 5)).toThrow(UnknownSeatError);
    expect(() => plan().moveGuest("a1", "t7", 0)).toThrow(UnknownSeatError);
    expect(() => plan().moveGuest("parti", "t7", 3)).toThrow(GuestNotSeatedHereError);
    const full = load([booking("a", 4), booking("b", 1)]);
    full.placeBookings(["a"], ["t7"]);
    expect(() => full.moveGuest("b1", "t7", null)).toThrow("Il manque 1 place à la table 7.");
  });

  it("d'une tablée verrouillée, refuse et dit de déverrouiller", () => {
    const locked = load([booking("a", 1), booking("b", 1)], {
      parties: [{ id: "p1", locked: true, bookingRefs: ["a", "b"] }],
    });
    expect(() => locked.moveGuest("a1", "t7", null)).toThrow(LockedPartyError);
    expect(() => locked.moveGuest("a1", "t7", null)).toThrow(/déverrouillez-la d'abord/u);
    locked.setLocked("p1", false);
    expect(locked.moveGuest("a1", "t7", null)).not.toBeNull();
  });
});

describe("rendre des places", () => {
  it("emmène la tablée verrouillée ; refait, ne change rien", () => {
    const plan = load([booking("a", 1), booking("b", 1)], {
      assignments: seated({ a1: "t7#1", b1: "t8#1" }),
      parties: [{ id: "p1", locked: true, bookingRefs: ["a", "b"] }],
    });
    expect(plan.releaseBookings(["a"])).toEqual({ bookingCount: 2, guestCount: 2 });
    expect(seatsOf(plan)).toEqual({});
    expect(plan.releaseBookings(["a"])).toBeNull();
    expect(versionOf(plan)).toBe(6);
  });
});
