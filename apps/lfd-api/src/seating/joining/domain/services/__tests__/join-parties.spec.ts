import {
  booking,
  seated,
  snapshot,
} from "../../../../plan/domain/entities/__tests__/plan.fixture.js";
import { SeatingPlan, type PlanSnapshot } from "../../../../plan/domain/entities/seating-plan.js";
import { PartyRequest } from "../../entities/party-request.js";
import { joinParties, partySizeOf, requestStateOf, stillMatters } from "../join-parties.js";

const LIVE = [booking("a", 2), booking("b", 1), booking("c", 3)];
const party = (locked: boolean, ...bookingRefs: string[]) => ({
  id: bookingRefs.join(""),
  locked,
  bookingRefs,
});
const plan = (over: Partial<PlanSnapshot> = {}, live = LIVE) =>
  SeatingPlan.rehydrate(snapshot(over), live);

/** Le tableau du § 10 de `plan-de-table.md` : `a` entre le code de `b`. */
describe("un ami entre le code", () => {
  it("aucune n'est placée ni verrouillée : elles fusionnent tout de suite", () => {
    const free = plan();
    expect(joinParties(free, "a", "b", "p1")).toBe("merged");
    expect(partySizeOf(free, "a")).toBe(3);
    expect(free.partyOf("a")?.locked).toBe(false);
  });

  it("la tablée de l'autre vient entière, et garde son identifiant", () => {
    const grouped = plan({ parties: [party(false, "b", "c")] });
    expect(joinParties(grouped, "a", "b", "p1")).toBe("merged");
    expect(grouped.partyOf("a")).toMatchObject({ id: "bc" });
    expect(partySizeOf(grouped, "c")).toBe(6);
  });

  it.each<[string, Partial<PlanSnapshot>]>([
    ["la visée est placée", { assignments: seated({ b1: "t7#1" }) }],
    ["celle qui demande est placée", { assignments: seated({ a2: "t7#1" }) }],
    [
      "un ami de la visée est placé",
      { parties: [party(false, "b", "c")], assignments: seated({ c3: "t9#1" }) },
    ],
    ["la visée est verrouillée", { parties: [party(true, "b", "c")] }],
    ["celle qui demande est verrouillée", { parties: [party(true, "a", "c")] }],
  ])("%s : l'équipe décide, personne ne bouge", (_case, over) => {
    const settled = plan(over);
    const before = settled.toPersistence();
    expect(joinParties(settled, "a", "b", "p1")).toBe("waits");
    expect(settled.toPersistence()).toEqual(before);
  });

  it("déjà réunies, ou soi-même : rien, même verrouillées", () => {
    const together = plan({ parties: [party(true, "a", "b")] });
    expect(joinParties(together, "a", "b", "p1")).toBe("together");
    expect(joinParties(together, "c", "c", "p1")).toBe("together");
    expect(together.toPersistence().version).toBe(5);
  });
});

describe("une demande a un objet", () => {
  const request = PartyRequest.ask({
    id: "r1",
    subject: { type: "session", id: "s1" },
    bookingRef: "a",
    targetBookingRef: "b",
    requestedAt: new Date(),
  });

  it("tant que les deux vivent, séparées", () => {
    expect(stillMatters(plan(), request)).toBe(true);
    expect(stillMatters(plan({}, [booking("a", 2)]), request)).toBe(false);
    expect(stillMatters(plan({ parties: [party(false, "a", "b")] }), request)).toBe(false);
  });

  it("le client lit où elle en est, et plus rien quand elle n'a plus d'objet", () => {
    expect(requestStateOf(plan(), null)).toBe("none");
    expect(requestStateOf(plan(), request)).toBe("pending");
    request.decide(false, new Date());
    expect(requestStateOf(plan(), request)).toBe("declined");
    expect(requestStateOf(plan({ parties: [party(false, "a", "b")] }), request)).toBe("none");
  });
});
