import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import { booking, ENTRY, snapshot } from "../../../plan/domain/entities/__tests__/plan.fixture.js";
import {
  InMemoryAnswers,
  InMemoryCelebrations,
  NutsCatalogue,
} from "../../../service/application/__tests__/service-doubles.js";
import { ServiceShelves } from "../../../service/application/service-shelves.js";
import { answered, declaration } from "../../../service/domain/__tests__/service.fixture.js";
import {
  InMemoryPlans,
  OneEveningApplication,
  SESSION,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import {
  ConsentTextChangedError,
  NoMealToPrepareError,
  NoTableForBookingError,
  OnlineAnswersClosedError,
  OnlineChangesClosedError,
} from "../../domain/errors/guest-errors.js";
import { PublicAnswersPolicy } from "../../domain/public-answers.js";
import { GuestPlans } from "../guest-plans.js";
import { OwnAnswers } from "../own-answers.js";

const HOUR_MS = 3_600_000;
const NOW = new Date();

function scene({ open = true, servesMeal = true, hoursBefore = 100, planned = true } = {}) {
  const application = new OneEveningApplication();
  application.bookings = [booking("a", 2), booking("late", 1, ENTRY)];
  const journal = new RecordingSeatingJournal();
  const answers = new InMemoryAnswers();
  const clock = new FixedClock(NOW);
  const own = new OwnAnswers(
    wallsOf(application),
    new ServiceShelves(
      new InMemoryPlans(planned ? snapshot({ subject: SESSION, servesMeal }) : null),
      journal,
      new DirectUnitOfWork(),
      answers,
      new InMemoryCelebrations(),
    ),
    new GuestPlans(clock),
    new NutsCatalogue(),
    new PublicAnswersPolicy(open),
    clock,
  );
  const visit = { subject: SESSION, startsAt: new Date(NOW.getTime() + hoursBefore * HOUR_MS) };
  return {
    journal,
    answers,
    record: (ref: string, over = {}) => own.record(visit, ref, declaration(over)),
    erase: (ref: string) => own.erase(SESSION, ref),
  };
}

describe("un convive répond en ligne", () => {
  it("🔴 fermé, rien ne s'enregistre ; effacer marche", async () => {
    const { answers, erase, record } = scene({ open: false });
    await expect(record("a1")).rejects.toThrow(OnlineAnswersClosedError);
    await answers.save(answered("a1"));
    await erase("a1");
    expect(answers.rows.size).toBe(0);
  });

  it("ouvert, la réponse s'enregistre ; le journal ne dit ni qui, ni quoi", async () => {
    const { answers, journal, record } = scene();
    await record("a1");
    expect(answers.rows.has("a1")).toBe(true);
    expect(journal.types()).toEqual(["seating_guest_allergies.recorded"]);
    expect(JSON.stringify(journal.entries)).not.toMatch(/a1|hazelnut|Noisettes/u);
  });

  it("refuse après la date limite, sans repas, hors de table ou sur un vieux texte", async () => {
    await expect(scene({ hoursBefore: 48 }).record("a1")).rejects.toThrow(OnlineChangesClosedError);
    await expect(scene({ servesMeal: false }).record("a1")).rejects.toThrow(NoMealToPrepareError);
    await expect(scene().record("late1")).rejects.toThrow(NoTableForBookingError);
    await expect(scene({ planned: false }).record("a1")).rejects.toThrow(NoTableForBookingError);
    await expect(scene().record("a1", { consentVersion: "older" })).rejects.toThrow(
      ConsentTextChangedError,
    );
  });

  it("effacer n'est jamais refusé, et ne s'inscrit qu'une fois", async () => {
    const { answers, erase, journal } = scene({ planned: false, hoursBefore: 0 });
    await answers.save(answered("a1"));
    await erase("a1");
    await erase("a1");
    expect(answers.rows.size).toBe(0);
    expect(journal.types()).toEqual(["seating_guest_allergies.erased"]);
  });
});
