import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import {
  InMemoryCodes,
  InMemoryRequests,
  ListedCodes,
} from "../../../joining/application/__tests__/joining-doubles.js";
import { BookingCode } from "../../../joining/domain/entities/booking-code.js";
import { UnknownPartyCodeError } from "../../../joining/domain/errors/joining-errors.js";
import { LockedPlans } from "../../../plan/application/locked-plans.js";
import {
  booking,
  ENTRY,
  seated,
  snapshot,
} from "../../../plan/domain/entities/__tests__/plan.fixture.js";
import type { PlanSnapshot } from "../../../plan/domain/entities/seating-plan.js";
import {
  InMemoryPlans,
  OneEveningApplication,
  SESSION,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import {
  NoTableForBookingError,
  OnlineChangesClosedError,
} from "../../domain/errors/guest-errors.js";
import { CodedInvitations } from "../coded-invitations.js";
import { GuestPlans } from "../guest-plans.js";

const HOUR_MS = 3_600_000;
const NOW = new Date();

function scene(over: Partial<PlanSnapshot> | null = {}, hoursBefore = 100) {
  const application = new OneEveningApplication();
  application.bookings = [
    booking("a", 2),
    booking("b", 1),
    booking("c", 3),
    booking("late", 1, ENTRY),
  ];
  const plans = new InMemoryPlans(over === null ? null : snapshot({ subject: SESSION, ...over }));
  const journal = new RecordingSeatingJournal();
  const codes = new InMemoryCodes();
  const requests = new InMemoryRequests();
  const clock = new FixedClock(NOW);
  const invitations = new CodedInvitations(
    wallsOf(application),
    new LockedPlans(plans, journal, new DirectUnitOfWork()),
    new GuestPlans(clock),
    codes,
    requests,
    new ListedCodes(),
    new FixedIdGenerator("id"),
    clock,
  );
  const visit = { subject: SESSION, startsAt: new Date(NOW.getTime() + hoursBefore * HOUR_MS) };
  return {
    application,
    plans,
    journal,
    codes,
    requests,
    codeFor: (ref: string) => invitations.codeFor(visit, ref),
    join: (ref: string, code: string) => invitations.join(visit, ref, code),
  };
}

describe("le code d'une réservation", () => {
  it("naît à la demande, reste le même, et ne s'écrit pas au journal", async () => {
    const { journal, codeFor } = scene();
    expect([await codeFor("a"), await codeFor("a"), await codeFor("b")]).toEqual([
      "AAAA2222",
      "AAAA2222",
      "BBBB3333",
    ]);
    expect(journal.types()).toEqual([
      "seating_plan.party_code_created",
      "seating_plan.party_code_created",
    ]);
    expect(JSON.stringify(journal.entries)).not.toMatch(/AAAA2222|"a"/u);
  });

  it("refusé sans plan, sans convive à table, ou la date limite passée", async () => {
    await expect(scene(null).codeFor("a")).rejects.toThrow(NoTableForBookingError);
    await expect(scene().codeFor("late")).rejects.toThrow(NoTableForBookingError);
    await expect(scene({}, 48).codeFor("a")).rejects.toThrow(OnlineChangesClosedError);
  });
});

describe("entrer le code d'un ami", () => {
  it("réunit tout de suite ; le code de l'un ou de l'autre mène à la même tablée", async () => {
    const { plans, journal, codeFor, join } = scene();
    const [ofA, ofB] = [await codeFor("a"), await codeFor("b")];
    expect(await join("b", ofA)).toEqual({ outcome: "joined", partySize: 3 });
    expect(await join("c", ofB.toLowerCase())).toEqual({ outcome: "joined", partySize: 6 });
    expect(await join("c", ofA)).toEqual({ outcome: "joined", partySize: 6 });
    expect(plans.row?.parties).toHaveLength(1);
    expect(journal.types().slice(2)).toEqual([
      "seating_plan.party_joined",
      "seating_plan.party_joined",
    ]);
  });

  it("une tablée placée : une seule demande attend, la dernière", async () => {
    const { plans, journal, requests, codeFor, join } = scene({
      assignments: seated({ a1: "t7#1", c1: "t8#1" }),
    });
    const [ofA, ofC] = [await codeFor("a"), await codeFor("c")];
    expect(await join("b", ofA)).toEqual({ outcome: "pending", partySize: null });
    await join("b", ofA);
    await join("b", ofC);
    expect([...requests.rows.values()]).toMatchObject([
      { bookingRef: "b", targetBookingRef: "c", outcome: "pending" },
    ]);
    expect(plans.saves).toBe(0);
    expect(journal.types().slice(2)).toEqual([
      "seating_plan.party_requested",
      "seating_plan.party_requested",
    ]);
  });

  it("inconnu, illisible, d'une autre soirée ou d'une réservation partie : la même réponse", async () => {
    const { application, codes, codeFor, join } = scene();
    const ofA = await codeFor("a");
    await codes.add([BookingCode.of({ ...SESSION, id: "s2" }, "a", "ZZZZ9999")]);
    application.bookings = [booking("b", 1)];
    for (const typed of ["YYYY8888", "?", "ZZZZ9999", ofA]) {
      await expect(join("b", typed)).rejects.toThrow(UnknownPartyCodeError);
    }
  });

  it("son propre code ne fait rien", async () => {
    const { plans, codeFor, join } = scene();
    expect(await join("a", await codeFor("a"))).toEqual({ outcome: "joined", partySize: null });
    expect(plans.saves).toBe(0);
  });
});
