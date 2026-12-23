import type {
  SeatingAllergiesView,
  SeatingCelebrationView,
  SeatingServiceGuestView,
  SeatingServiceSheetView,
} from "@lfd/backoffice-contracts";

import {
  allergyReadingOf,
  celebratingBookingsOf,
  celebrationBadge,
  celebrationsOf,
  clockLabel,
  offListCount,
} from "../service-sheet";

const answer = (change: Partial<SeatingAllergiesView>): SeatingAllergiesView => ({
  answer: "declared",
  choices: [],
  note: "",
  answeredAt: null,
  ...change,
});

const guest = (
  ref: string,
  change: Partial<SeatingServiceGuestView> = {},
): SeatingServiceGuestView => ({
  ref,
  name: null,
  bookingRef: "A",
  bookingName: "Dupont",
  seatNumber: 1,
  ...change,
});

const birthday: SeatingCelebrationView = {
  bookingRef: "A",
  bookingName: "Dupont",
  kind: "birthday",
  note: "",
  guestRef: null,
  guestName: null,
  surprise: false,
};

const sheet = (change: Partial<SeatingServiceSheetView>): SeatingServiceSheetView => ({
  label: "",
  readAt: "",
  fingerprint: "",
  servesMeal: true,
  allergiesVisible: true,
  tables: [],
  unseated: [],
  unseatedCelebrations: [],
  totals: [],
  unansweredCount: 0,
  ...change,
});

describe("allergyReadingOf", () => {
  it("un champ absent est un accès réservé, jamais une réponse", () => {
    expect(allergyReadingOf(guest("g"))).toEqual({ kind: "restricted" });
    expect(allergyReadingOf(guest("g", { allergies: undefined }))).toEqual({ kind: "restricted" });
  });

  it("sans réponse, aucune et la liste restent trois choses", () => {
    const reading = (change: Partial<SeatingAllergiesView>) =>
      allergyReadingOf(guest("g", { allergies: answer(change) }));
    expect(reading({ answer: "unanswered" })).toEqual({ kind: "unanswered" });
    expect(reading({ answer: "none" })).toEqual({ kind: "none" });
    expect(
      reading({ choices: [{ kind: "entry", key: "nut", label: "Noisettes" }], note: " traces " }),
    ).toEqual({ kind: "declared", labels: ["Noisettes"], note: "traces" });
  });
});

describe("la fiche", () => {
  it("compte à part les précisions, que les totaux ne voient pas", () => {
    const held = sheet({
      unseated: [
        guest("1", { allergies: answer({ note: "kiwi" }) }),
        guest("2", { allergies: answer({ answer: "none" }) }),
        guest("3"),
      ],
    });
    expect(offListCount(held)).toBe(1);
  });

  it("rassemble une réservation répartie sur deux tables, avec ce qu’elle fête", () => {
    const at = (tableId: string, number: number, celebrations = [birthday]) => ({
      tableId,
      number,
      guests: [guest(tableId, { seatNumber: 2 })],
      celebrations,
    });
    const held = sheet({ tables: [at("t1", 1), at("t2", 2, [])] });
    expect(celebrationsOf(held)).toEqual([birthday]);
    expect(celebratingBookingsOf(held)).toEqual([
      {
        ref: "A",
        name: "Dupont",
        guests: [
          { ref: "t1", label: "invité de Dupont (table 1, place 2)" },
          { ref: "t2", label: "invité de Dupont (table 2, place 2)" },
        ],
        celebration: birthday,
      },
    ]);
  });

  it("la pastille dit la surprise, et l’heure se lit à Paris", () => {
    expect(celebrationBadge(birthday)).toBe("Anniversaire");
    expect(celebrationBadge({ ...birthday, surprise: true })).toBe("Anniversaire, surprise");
    expect(clockLabel("2026-01-10T18:42:00.000Z")).toBe("19 h 42");
    expect(clockLabel("2026-01-10T07:05:00.000Z")).toBe("8 h 05");
  });
});
