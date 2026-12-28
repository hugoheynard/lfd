import { PartyRequestAlreadyDecidedError } from "../../errors/joining-errors.js";
import { PartyRequest } from "../party-request.js";

const ASKED = new Date();
const LATER = new Date(ASKED.getTime() + 60_000);

const asked = () =>
  PartyRequest.ask({
    id: "r1",
    subject: { type: "session", id: "s1" },
    bookingRef: "a",
    targetBookingRef: "b",
    requestedAt: ASKED,
  });

describe("une demande de réunion", () => {
  it("se tranche une fois : la même réponse ne change rien, l'autre est refusée", () => {
    const request = asked();
    expect(request.decide(false, LATER)).toBe(true);
    expect(request.toPersistence()).toMatchObject({ outcome: "declined", decidedAt: LATER });
    expect(request.decide(false, new Date())).toBe(false);
    expect(() => request.decide(true, new Date())).toThrow(PartyRequestAlreadyDecidedError);
  });

  it("change de cible tant qu'elle attend, et repart à cette date", () => {
    const request = asked();
    expect(request.retarget("b", LATER)).toBe(false);
    expect(request.toPersistence().requestedAt).toBe(ASKED);
    expect(request.retarget("c", LATER)).toBe(true);
    expect(request.toPersistence()).toMatchObject({ targetBookingRef: "c", requestedAt: LATER });
    request.decide(true, LATER);
    expect(() => request.retarget("b", LATER)).toThrow(PartyRequestAlreadyDecidedError);
  });
});
