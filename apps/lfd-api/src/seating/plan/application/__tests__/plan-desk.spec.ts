import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import {
  InMemoryPlans,
  INSIDER,
  OneEveningApplication,
  SESSION,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { SeatingSubjectNotFoundError } from "../../../shared/domain/seating-errors.js";
import { booking, snapshot } from "../../domain/entities/__tests__/plan.fixture.js";
import type { PlanSnapshot } from "../../domain/entities/seating-plan.js";
import { NotEnoughSeatsError, SeatingPlanNotOpenError } from "../../domain/errors/plan-errors.js";
import { FormSeatingPartyCommand, FormSeatingPartyHandler } from "../form-party.js";
import { PlaceSeatingBookingsCommand, PlaceSeatingBookingsHandler } from "../place-bookings.js";
import { PlanDesk } from "../plan-desk.js";

function scene(row: PlanSnapshot | null = snapshot({ subject: SESSION })) {
  const log: string[] = [];
  const application = new OneEveningApplication(log);
  application.bookings = [booking("a", 2), booking("b", 5)];
  const plans = new InMemoryPlans(row, log);
  const journal = new RecordingSeatingJournal();
  const desk = new PlanDesk(wallsOf(application), plans, journal, new DirectUnitOfWork());
  const place = (bookingRef: string, staffUserId = INSIDER, subject = SESSION) =>
    new PlaceSeatingBookingsHandler(desk).execute(
      new PlaceSeatingBookingsCommand({ subject, staffUserId }, [bookingRef], ["t7"], null),
    );
  return { log, application, plans, journal, desk, place };
}

describe("un geste sur le plan", () => {
  it("verrouille avant de lire les billets, enregistre et inscrit le fait sans aucun nom", async () => {
    const { log, plans, journal, place } = scene();
    await place("a");
    expect(log).toEqual(["lock", "live"]);
    expect(plans.row?.assignments).toHaveLength(2);
    expect(journal.entries).toEqual([
      {
        type: "seating_plan.bookings_placed",
        subjectType: "seating_plan",
        subjectId: "s1",
        payload: { planSubjectType: "session", bookingCount: 1, guestCount: 2, tableNumbers: [7] },
      },
    ]);
  });

  it("refait à l'identique, ni écriture ni fait", async () => {
    const { plans, journal, place } = scene();
    await place("a");
    await place("a");
    expect(plans.saves).toBe(1);
    expect(journal.entries).toHaveLength(1);
  });

  it("refusé par le plan, il n'écrit ni n'inscrit rien", async () => {
    const { plans, journal, place } = scene();
    await expect(place("b")).rejects.toThrow(NotEnoughSeatsError);
    expect(plans.saves).toBe(0);
    expect(journal.entries).toEqual([]);
  });

  it("hors du mur, sujet inconnu ou type inconnu : le même refus, sans toucher au plan", async () => {
    const { log, place } = scene();
    await expect(place("a", "staff-autre")).rejects.toThrow(SeatingSubjectNotFoundError);
    await expect(place("a", INSIDER, { ...SESSION, id: "s2" })).rejects.toThrow(
      SeatingSubjectNotFoundError,
    );
    await expect(place("a", INSIDER, { ...SESSION, type: "bal" })).rejects.toThrow(
      SeatingSubjectNotFoundError,
    );
    expect(log).toEqual([]);
  });

  it("sans plan ouvert, il le dit", async () => {
    await expect(scene(null).place("a")).rejects.toThrow(SeatingPlanNotOpenError);
  });

  it("réunir rend la tablée formée, et la même quand elle existe déjà", async () => {
    const { desk, journal } = scene();
    const handler = new FormSeatingPartyHandler(
      desk,
      new FixedIdGenerator("party"),
      new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date())),
    );
    const target = { subject: SESSION, staffUserId: INSIDER };
    const form = (click: string) =>
      handler.execute(new FormSeatingPartyCommand(target, ["a", "b"], click));
    expect(await form("clic-1")).toBe("party_000001");
    expect(await form("clic-1")).toBe("party_000001");
    expect(await form("clic-2")).toBe("party_000001");
    expect(journal.types()).toEqual(["seating_plan.party_formed"]);
  });
});
