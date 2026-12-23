import type { SeatingBooking } from "../../../../channels/subjects/index.js";
import {
  BookingNotSeatedHereError,
  PartyTooSmallError,
  SeatingPartyNotFoundError,
} from "../../errors/plan-errors.js";
import type { Party } from "../party-book.js";
import { SeatingPlan, type PlanSnapshot } from "../seating-plan.js";
import { booking, seated, snapshot } from "./plan.fixture.js";

const LIVE = ["a", "b", "c", "d"].map((ref) => booking(ref, 2));
const load = (over: Partial<PlanSnapshot> = {}, live: readonly SeatingBooking[] = LIVE) =>
  SeatingPlan.rehydrate(snapshot(over), live);
const party = (id: string, bookingRefs: readonly string[], locked = false): Party => ({
  id,
  locked,
  bookingRefs,
});

describe("former une tablée", () => {
  it("réunit deux réservations sans déplacer personne", () => {
    const plan = load({ assignments: seated({ a1: "t7#1" }) });
    expect(plan.formParty(["a", "b"], "p1")).toEqual({
      party: party("p1", ["a", "b"]),
      changed: true,
    });
    expect(plan.toPersistence()).toMatchObject({
      assignments: seated({ a1: "t7#1" }),
      version: 6,
    });
  });

  it("fusionne les tablées entières, garde l'identifiant de la première et le verrou de l'autre", () => {
    const plan = load({ parties: [party("p1", ["a", "b"]), party("p2", ["c", "d"], true)] });
    const { party: merged } = plan.formParty(["b", "c"], "neuve");
    expect(merged).toEqual(party("p1", ["a", "b", "c", "d"], true));
    expect(plan.toPersistence().parties).toEqual([merged]);
  });

  it("déjà réunies, rend leur tablée sans rien écrire", () => {
    const plan = load({ parties: [party("p1", ["a", "b", "c"])] });
    expect(plan.formParty(["a", "c"], "neuve")).toMatchObject({
      party: { id: "p1" },
      changed: false,
    });
    expect(plan.toPersistence().version).toBe(5);
  });

  it("refuse une seule réservation, même citée deux fois, et une réservation partie", () => {
    expect(() => load().formParty(["a"], "p1")).toThrow(PartyTooSmallError);
    expect(() => load().formParty(["a", "a"], "p1")).toThrow(PartyTooSmallError);
    expect(() => load().formParty(["a", "partie"], "p1")).toThrow(BookingNotSeatedHereError);
  });
});

describe("verrouiller, détacher", () => {
  it("pose le verrou une fois", () => {
    const plan = load({ parties: [party("p1", ["a", "b"])] });
    expect(plan.setLocked("p1", true)).toBe(true);
    expect(plan.setLocked("p1", true)).toBe(false);
    expect(() => plan.setLocked("absente", true)).toThrow(SeatingPartyNotFoundError);
  });

  it("détache une réservation, qui garde ses places", () => {
    const plan = load({
      parties: [party("p1", ["a", "b", "c"])],
      assignments: seated({ c1: "t7#1" }),
    });
    expect(plan.detachBooking("p1", "c")).toBe(true);
    expect(plan.partyOf("a")?.bookingRefs).toEqual(["a", "b"]);
    expect(plan.partyOf("c")).toBeNull();
    expect(plan.seatOf("c1")).toEqual({ tableId: "t7", seatNumber: 1 });
  });

  it("réduite à une réservation, la tablée disparaît ; refait, rien ne change", () => {
    const plan = load({ parties: [party("p1", ["a", "b"])] });
    expect(plan.detachBooking("p1", "a")).toBe(true);
    expect(plan.toPersistence().parties).toEqual([]);
    expect(plan.detachBooking("p1", "a")).toBe(false);
  });

  it("ne détache pas d'une tablée la réservation d'une autre", () => {
    const plan = load({ parties: [party("p1", ["a", "b"]), party("p2", ["c", "d"])] });
    expect(() => plan.detachBooking("p1", "c")).toThrow(SeatingPartyNotFoundError);
  });
});

describe("une tablée éparpillée", () => {
  const scattered = (seats: Readonly<Record<string, string>>) => {
    const tablee = party("p1", ["a", "b"]);
    return load({ parties: [tablee], assignments: seated(seats) }).isScattered(tablee);
  };

  it("côte à côte, même en passant par la première place : non", () => {
    expect(scattered({ a1: "t9#7", a2: "t9#8", b1: "t9#1", b2: "t9#2" })).toBe(false);
  });

  it("à la même table avec un trou, ou à deux tables : oui", () => {
    expect(scattered({ a1: "t9#1", a2: "t9#2", b1: "t9#4", b2: "t9#5" })).toBe(true);
    expect(scattered({ a1: "t7#1", a2: "t7#2", b1: "t8#1", b2: "t8#2" })).toBe(true);
  });

  it("tant que tous ne sont pas placés, ou qu'aucun ne l'est : non", () => {
    expect(scattered({ a1: "t9#1", b1: "t8#4" })).toBe(false);
    expect(scattered({})).toBe(false);
  });
});
