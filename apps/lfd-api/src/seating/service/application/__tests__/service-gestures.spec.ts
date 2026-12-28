import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import { booking, snapshot } from "../../../plan/domain/entities/__tests__/plan.fixture.js";
import {
  BookingNotSeatedHereError,
  GuestNotSeatedHereError,
} from "../../../plan/domain/errors/plan-errors.js";
import {
  InMemoryPlans,
  INSIDER,
  OneEveningApplication,
  SESSION,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { SeatingSubjectNotFoundError } from "../../../shared/domain/seating-errors.js";
import { declaration, HAZELNUT } from "../../domain/__tests__/service.fixture.js";
import { CONSENT_VERSION } from "../../domain/consent.js";
import type { AllergyDeclaration } from "../../domain/entities/guest-allergies.js";
import {
  AllergyChoiceNotProposedError,
  NoMealServedError,
} from "../../domain/errors/service-errors.js";
import { EraseCelebrationCommand, EraseCelebrationHandler } from "../erase-celebration.js";
import {
  EraseGuestAllergiesCommand,
  EraseGuestAllergiesHandler,
} from "../erase-guest-allergies.js";
import {
  GetSeatingAllergyOptionsHandler,
  GetSeatingAllergyOptionsQuery,
} from "../get-allergy-options.js";
import { RecordCelebrationCommand, RecordCelebrationHandler } from "../record-celebration.js";
import {
  RecordGuestAllergiesCommand,
  RecordGuestAllergiesHandler,
} from "../record-guest-allergies.js";
import { ServiceDesk } from "../service-desk.js";
import { ServiceShelves } from "../service-shelves.js";
import { InMemoryAnswers, InMemoryCelebrations, NutsCatalogue } from "./service-doubles.js";

const BIRTHDAY = { kind: "birthday", note: "40 ans", guestRef: null, surprise: false } as const;

function scene(servesMeal = true, staffUserId = INSIDER) {
  const application = new OneEveningApplication();
  application.bookings = [booking("a", 2), booking("late", 1, "entry")];
  const plans = new InMemoryPlans(snapshot({ subject: SESSION, servesMeal }));
  const journal = new RecordingSeatingJournal();
  const answers = new InMemoryAnswers();
  const celebrations = new InMemoryCelebrations();
  const desk = new ServiceDesk(
    wallsOf(application),
    new ServiceShelves(plans, journal, new DirectUnitOfWork(), answers, celebrations),
  );
  const clock = new FixedClock(new Date());
  const target = { subject: SESSION, staffUserId };
  return {
    application,
    journal,
    answers,
    celebrations,
    clock,
    record: (guestRef: string, over: Partial<AllergyDeclaration> = {}) =>
      new RecordGuestAllergiesHandler(desk, new NutsCatalogue(), clock).execute(
        new RecordGuestAllergiesCommand(target, guestRef, declaration(over)),
      ),
    erase: (guestRef: string) =>
      new EraseGuestAllergiesHandler(desk).execute(
        new EraseGuestAllergiesCommand(target, guestRef),
      ),
    celebrate: (bookingRef: string) =>
      new RecordCelebrationHandler(desk).execute(
        new RecordCelebrationCommand(target, bookingRef, BIRTHDAY),
      ),
    uncelebrate: (bookingRef: string) =>
      new EraseCelebrationHandler(desk).execute(new EraseCelebrationCommand(target, bookingRef)),
  };
}

describe("enregistrer les allergies d'un convive", () => {
  it("garde la réponse ; le fait porte sur le plan et ne dit ni laquelle, ni de qui", async () => {
    const { answers, journal, record } = scene();
    await record("a1");
    expect(answers.rows.get("a1")?.toPersistence().choices).toEqual([
      { ...HAZELNUT, label: "Noisettes" },
    ]);
    expect(journal.entries).toEqual([
      {
        type: "seating_guest_allergies.recorded",
        subjectType: "seating_plan",
        subjectId: "s1",
        payload: { planSubjectType: "session" },
      },
    ]);
  });

  it("la même réponse ne s'écrit ni ne s'inscrit ; d'une autre personne, si", async () => {
    const { application, answers, clock, journal, record } = scene();
    await record("a1");
    const first = answers.rows.get("a1");
    clock.advanceMs(60_000);
    await record("a1");
    expect(answers.rows.get("a1")).toBe(first);
    application.bookings = [booking("a", 2)].map((one) => ({
      ...one,
      guests: one.guests.map((guest) => ({ ...guest, personRev: 1 })),
    }));
    await record("a1");
    expect(answers.rows.get("a1")?.toPersistence().personRev).toBe(1);
    expect(journal.entries).toHaveLength(2);
  });

  it("refuse un convive mort ou qui n'est pas à table, et un allergène archivé", async () => {
    const { answers, record } = scene();
    await expect(record("gone")).rejects.toThrow(GuestNotSeatedHereError);
    await expect(record("late1")).rejects.toThrow(GuestNotSeatedHereError);
    for (const key of ["walnut", "old1"]) {
      await expect(record("a1", { choices: [{ kind: "entry", key }] })).rejects.toThrow(
        AllergyChoiceNotProposedError,
      );
    }
    expect(answers.rows.size).toBe(0);
  });

  it("sans repas, refuse et dit quoi faire", async () => {
    await expect(scene(false).record("a1")).rejects.toThrow(NoMealServedError);
    await expect(scene(false).record("a1")).rejects.toThrow(/réglages du plan/u);
  });

  it("le mur d'abord, pour chaque geste", async () => {
    const outside = scene(true, "staff-autre");
    for (const refused of [
      outside.record("a1"),
      outside.erase("a1"),
      outside.celebrate("a"),
      outside.uncelebrate("a"),
    ]) {
      await expect(refused).rejects.toThrow(SeatingSubjectNotFoundError);
    }
  });
});

describe("effacer, et célébrer", () => {
  it("retirer l'accord efface toujours, même le billet mort ; refait, rien ne s'inscrit", async () => {
    const { application, answers, journal, record, erase } = scene();
    await record("a1");
    application.bookings = [];
    await erase("a1");
    await erase("a1");
    expect(answers.rows.size).toBe(0);
    expect(journal.types()).toEqual([
      "seating_guest_allergies.recorded",
      "seating_guest_allergies.erased",
    ]);
  });

  it("une réservation à table fête une fois, puis plus rien", async () => {
    const { celebrations, journal, celebrate, uncelebrate } = scene();
    await celebrate("a");
    await celebrate("a");
    expect(celebrations.rows.size).toBe(1);
    await expect(celebrate("late")).rejects.toThrow(BookingNotSeatedHereError);
    await uncelebrate("a");
    await uncelebrate("a");
    expect(celebrations.rows.size).toBe(0);
    expect(journal.types()).toEqual(["seating_celebration.recorded", "seating_celebration.erased"]);
    expect(JSON.stringify(journal.entries)).not.toMatch(/40 ans|Famille/u);
  });
});

describe("la liste à cocher", () => {
  it("ne propose rien d'archivé, et porte le texte d'accord et sa version", async () => {
    const handler = new GetSeatingAllergyOptionsHandler(
      wallsOf(new OneEveningApplication()),
      new NutsCatalogue(),
    );
    expect(
      await handler.execute(new GetSeatingAllergyOptionsQuery(SESSION, INSIDER)),
    ).toMatchObject({
      categories: [
        {
          key: "tree_nuts",
          label: "Fruits à coque",
          entries: [{ code: "hazelnut", label: "Noisettes" }],
        },
      ],
      consentVersion: CONSENT_VERSION,
    });
    await expect(
      handler.execute(new GetSeatingAllergyOptionsQuery(SESSION, "staff-autre")),
    ).rejects.toThrow(SeatingSubjectNotFoundError);
  });
});
