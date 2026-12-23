import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import { LockedPlans } from "../../../plan/application/locked-plans.js";
import { booking, seated, snapshot } from "../../../plan/domain/entities/__tests__/plan.fixture.js";
import {
  InMemoryPlans,
  INSIDER,
  OneEveningApplication,
  SESSION,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { SeatingSubjectNotFoundError } from "../../../shared/domain/seating-errors.js";
import { PartyRequest } from "../../domain/entities/party-request.js";
import {
  PartyRequestAlreadyDecidedError,
  PartyRequestNotFoundError,
} from "../../domain/errors/joining-errors.js";
import { DecidePartyRequestCommand, DecidePartyRequestHandler } from "../decide-party-request.js";
import { PartyRequestDesk } from "../party-request-desk.js";
import { InMemoryRequests } from "./joining-doubles.js";

/** `a` veut rejoindre `b`, assis avec `c` dans une tablée verrouillée. */
async function scene(staffUserId = INSIDER) {
  const application = new OneEveningApplication();
  application.bookings = [booking("a", 2), booking("b", 1), booking("c", 1)];
  const plans = new InMemoryPlans(
    snapshot({
      subject: SESSION,
      assignments: seated({ a1: "t9#1", b1: "t7#1", c1: "t7#2" }),
      parties: [{ id: "bc", locked: true, bookingRefs: ["b", "c"] }],
    }),
  );
  const journal = new RecordingSeatingJournal();
  const requests = new InMemoryRequests();
  await requests.save(
    PartyRequest.ask({
      id: "r1",
      subject: SESSION,
      bookingRef: "a",
      targetBookingRef: "b",
      requestedAt: new Date(),
    }),
  );
  const handler = new DecidePartyRequestHandler(
    wallsOf(application),
    new PartyRequestDesk(
      new LockedPlans(plans, journal, new DirectUnitOfWork()),
      requests,
      new FixedIdGenerator("party"),
      new FixedClock(new Date()),
    ),
  );
  const decide = (accepted: boolean, id = "r1") =>
    handler.execute(new DecidePartyRequestCommand({ subject: SESSION, staffUserId }, id, accepted));
  return { application, plans, journal, requests, decide };
}

describe("l'équipe répond à une demande", () => {
  it("accepter réunit sans déplacer personne ; le verrou couvre l'ensemble", async () => {
    const { plans, journal, decide } = await scene();
    const before = plans.row?.assignments;
    await decide(true);
    expect(plans.row?.parties).toEqual([{ id: "bc", locked: true, bookingRefs: ["b", "c", "a"] }]);
    expect(plans.row?.assignments).toEqual(before);
    await decide(true);
    expect(journal.types()).toEqual(["seating_plan.party_request_accepted"]);
  });

  it("refuser garde l'issue, et ne touche pas au plan", async () => {
    const { plans, journal, requests, decide } = await scene();
    await decide(false);
    expect(requests.rows.get("r1")?.outcome).toBe("declined");
    expect(plans.saves).toBe(0);
    await expect(decide(true)).rejects.toThrow(PartyRequestAlreadyDecidedError);
    expect(journal.types()).toEqual(["seating_plan.party_request_declined"]);
  });

  it("inconnue, ou d'une réservation morte : elle ne se tranche plus", async () => {
    const { application, decide } = await scene();
    await expect(decide(true, "r9")).rejects.toThrow(PartyRequestNotFoundError);
    application.bookings = [booking("a", 2)];
    await expect(decide(false)).rejects.toThrow(PartyRequestNotFoundError);
  });

  it("le mur", async () => {
    const { decide } = await scene("staff-outsider");
    await expect(decide(true)).rejects.toThrow(SeatingSubjectNotFoundError);
  });
});
