import type {
  SeatingBookingView,
  SeatingPartyView,
  SeatingPlanTableView,
  SeatingPlanView,
} from "@lfd/backoffice-contracts";

import {
  celebrationTableOf,
  guestName,
  initialsOf,
  isPlaced,
  searchBookings,
  missingSeats,
  moversOf,
  needsSeveralTables,
  occupantsOf,
  openSeatsOf,
  progressLabel,
  seatKey,
  tableChoicesFor,
  unitName,
  unitsOf,
} from "../placement";

function booking(
  ref: string,
  seats: readonly (readonly [string, number] | null)[],
  partyId: string | null = null,
): SeatingBookingView {
  return {
    ref,
    name: `Réservation ${ref}`,
    partyId,
    guests: seats.map((seat, index) => ({
      ref: `${ref}${index + 1}`,
      name: null,
      categoryId: "dinner",
      seat: seat === null ? null : { tableId: seat[0], seatNumber: seat[1] },
    })),
  };
}

function plan(
  bookings: readonly SeatingBookingView[],
  sizes: Readonly<Record<string, number>>,
  parties: readonly SeatingPartyView[] = [],
): SeatingPlanView {
  const tables = Object.entries(sizes).map(([id, seats], index): SeatingPlanTableView => ({
    id,
    number: index + 1,
    shape: "round",
    xCm: 0,
    yCm: 0,
    widthCm: 150,
    lengthCm: 150,
    rotationDeg: 0,
    seats,
    arrangement: "around" as const,
    sections: [],
    closedSeats: [],
    modelId: null,
    seatList: Array.from({ length: seats }, (_, at) => ({
      number: at + 1,
      guestRef:
        bookings
          .flatMap(({ guests }) => guests)
          .find(({ seat }) => seat?.tableId === id && seat.seatNumber === at + 1)?.ref ?? null,
    })),
  }));
  return {
    subject: { type: "evening", id: "s" },
    label: "Une soirée",
    place: null,
    widthCm: 1000,
    lengthCm: 1000,
    categories: [],
    seatedCategoryIds: [],
    servesMeal: false,
    guestDeadlineHours: 48,
    tables,
    bookings,
    parties,
    requests: [],
    celebrations: [],
    capacity: tables.reduce((sum, { seats }) => sum + seats, 0),
    guestCount: bookings.reduce((sum, { guests }) => sum + guests.length, 0),
    seatedCount: 0,
    version: 1,
  };
}

const PARTY: SeatingPartyView = {
  id: "p",
  locked: true,
  bookingRefs: ["A", "C"],
  scattered: true,
};

describe("unitsOf", () => {
  it("regroupe une tablée à la place de sa première réservation", () => {
    const units = unitsOf(
      plan(
        [booking("A", [["t", 1]], "p"), booking("B", [null]), booking("C", [["u", 1]], "p")],
        { t: 4, u: 4 },
        [PARTY],
      ),
    );
    expect(units.map(({ key }) => key)).toEqual(["party:p", "booking:B"]);
    expect(units[0]).toMatchObject({ locked: true, scattered: true, tableNumbers: [1, 2] });
    expect(units.map(isPlaced)).toEqual([true, false]);
    expect(units.map(unitName)).toEqual([
      "Tablée de Réservation A, Réservation C",
      "Réservation B",
    ]);
  });
});

describe("placer", () => {
  it("une réservation d'une tablée verrouillée entraîne les autres", () => {
    const held = plan([booking("A", [null], "p"), booking("C", [null], "p")], { t: 4 }, [PARTY]);
    expect(moversOf(held, ["A"]).map(({ ref }) => ref)).toEqual(["A", "C"]);
    const free = plan(held.bookings, { t: 4 }, [{ ...PARTY, locked: false }]);
    expect(moversOf(free, ["A"]).map(({ ref }) => ref)).toEqual(["A"]);
  });

  it("les places déjà tenues par ceux qu'on déplace comptent comme libres", () => {
    const held = plan([booking("A", [["t", 1]]), booking("B", [["t", 2]])], { t: 4 });
    expect(tableChoicesFor(held, moversOf(held, ["A"]))).toEqual([
      { id: "t", number: 1, seats: 4, free: 3, sections: [] },
    ]);
  });

  it("plusieurs tables : trop grande, ou verrouillée et déjà répartie", () => {
    const big = plan([booking("A", [null, null, null])], { t: 2, u: 4 });
    expect(needsSeveralTables(big, ["A"], "t")).toBe(true);
    expect(needsSeveralTables(big, ["A"], "u")).toBe(false);
    const spread = plan(
      [booking("A", [["t", 1]], "p"), booking("C", [["u", 1]], "p")],
      { t: 4, u: 4 },
      [PARTY],
    );
    expect(needsSeveralTables(spread, ["A"], "t")).toBe(true);
  });

  it("ne propose que les chaises libres", () => {
    const held = plan([booking("A", [["t", 1]]), booking("B", [["t", 2]])], { t: 3 });
    const [table] = held.tables;
    expect(table === undefined ? [] : openSeatsOf(table)).toEqual([3]);
  });

  it("dit combien de places manquent dans toute la salle", () => {
    expect(missingSeats(plan([booking("A", [null, null, null])], { t: 2 }))).toBe(1);
    expect(missingSeats(plan([booking("A", [null])], { t: 2 }))).toBe(0);
  });
});

describe("progressLabel", () => {
  it("dit ce qui reste à faire, puis où sont les gens", () => {
    expect(progressLabel(4, 0, [])).toBe("à placer");
    expect(progressLabel(4, 2, [7])).toBe("2 à placer sur 4 · Table 7");
    expect(progressLabel(4, 4, [7, 8])).toBe("Tables 7, 8");
  });
});

describe("les noms", () => {
  it("un convive sans nom se dit par sa réservation", () => {
    const held = booking("A", [["t", 1]]);
    const [guest] = held.guests;
    expect(guest && guestName(guest, held)).toBe("invité de Réservation A");
    expect(occupantsOf(plan([held], { t: 2 })).get(seatKey("t", 1))).toEqual({
      guestRef: "A1",
      name: "invité de Réservation A",
      initials: "RA",
    });
  });

  it("garde la première et la dernière initiale", () => {
    expect(initialsOf("Marie de la Tour")).toBe("MT");
    expect(initialsOf("élodie")).toBe("É");
    expect(initialsOf("  ")).toBe("?");
  });

  it("cherche sans accents ni casse, convives compris", () => {
    const held = {
      ...booking("A", []),
      guests: [{ ref: "g", name: "Zoé Müller", categoryId: "d", seat: null }],
    };
    expect(searchBookings([held], "muller", (booking) => [booking])).toHaveLength(1);
    expect(searchBookings([held], "reservation", (booking) => [booking])).toHaveLength(1);
    expect(searchBookings([held], "", (booking) => [booking])).toHaveLength(1);
    expect(searchBookings([held], "durand", (booking) => [booking])).toHaveLength(0);
  });
});

describe("celebrationTableOf", () => {
  const split = booking("A", [["u", 1], ["t", 2], null]);
  const held = plan([split], { t: 4, u: 4 });

  it("à la table de qui est fêté, sinon à la première de la réservation", () => {
    expect(celebrationTableOf(held, split, "A1")).toBe("u");
    expect(celebrationTableOf(held, split, "A3")).toBe("t");
    expect(celebrationTableOf(held, split, null)).toBe("t");
    expect(celebrationTableOf(held, booking("B", [null]), null)).toBeNull();
  });
});
