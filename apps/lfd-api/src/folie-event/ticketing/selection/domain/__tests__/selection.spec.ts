import { Registrant } from "../../../registration/domain/registrant.js";
import type { PricedSeats } from "../seat-hold.js";
import {
  InvalidSelectionError,
  SelectionAddressCapReached,
  SelectionClosedError,
  SelectionExpiredError,
  SelectionOtherEventError,
} from "../selection-errors.js";
import { Selection, type HoldInput } from "../selection.js";

// Les dates ne se comparent qu'entre elles et à l'instant donné aux méthodes.
const OPENED = new Date("2026-03-01T10:00:00.000Z");
const MINUTE = 60_000;
const at = (minutes: number) => new Date(OPENED.getTime() + minutes * MINUTE);

const BUYER = Registrant.of({ email: "Ana@Example.fr", name: "Ana", language: "fr" });

function opened(holdMinutes = 10, latePaymentPolicy: "refund" | "overbook" = "refund") {
  return Selection.open({
    id: "sel1",
    secretHash: "hash",
    buyer: BUYER,
    legalEntityId: "arcs",
    eventId: "e1",
    clientIpHash: "ip",
    holdMinutes,
    latePaymentPolicy,
    at: OPENED,
  });
}

function seats(count: number, over: Partial<PricedSeats> = {}): PricedSeats {
  return {
    ticketTypeId: "t1",
    count,
    unitPriceCents: 1500,
    vatRatePercent: 5.5,
    priceRule: "base",
    floorCents: null,
    ...over,
  };
}

let ids = 0;
function holdInput(over: Partial<HoldInput> = {}): HoldInput {
  return {
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    priced: [seats(2)],
    maxPerAddress: new Map([["t1", 4]]),
    heldElsewhere: new Map(),
    at: at(1),
    nextId: () => `h${String((ids += 1))}`,
    ...over,
  };
}

describe("Selection", () => {
  it("fige l'échéance et la politique du paiement tardif à l'ouverture", () => {
    const selection = opened(15, "overbook").snapshot();
    expect(selection.expiresAt).toEqual(at(15));
    expect(selection.latePaymentPolicy).toBe("overbook");
    expect(selection.state).toBe("open");
    expect(selection.email).toBe("ana@example.fr");
  });

  it("refuse une durée de garde hors des bornes de l'événement", () => {
    expect(() => opened(4)).toThrow(InvalidSelectionError);
    expect(() => opened(31)).toThrow(InvalidSelectionError);
  });

  it("garde des places sans repousser l'échéance, et compte le total sur les prix figés", () => {
    const selection = opened();
    selection.hold(holdInput({ at: at(2) }));
    selection.hold(holdInput({ at: at(9), priced: [seats(1, { unitPriceCents: 2000 })] }));
    expect(selection.snapshot().expiresAt).toEqual(at(10));
    expect(selection.liveHolds).toHaveLength(2);
    expect(selection.totalCents).toBe(2 * 1500 + 2000);
  });

  it("refuse une ligne à l'échéance et après", () => {
    const selection = opened();
    expect(() => selection.hold(holdInput({ at: at(10) }))).toThrow(SelectionExpiredError);
    expect(() => selection.hold(holdInput({ at: at(11) }))).toThrow(SelectionExpiredError);
    expect(selection.liveHolds).toHaveLength(0);
  });

  it("refuse une séance d'un autre événement ou d'une autre société", () => {
    const selection = opened();
    expect(() => selection.hold(holdInput({ eventId: "e2" }))).toThrow(SelectionOtherEventError);
    expect(() => selection.hold(holdInput({ legalEntityId: "autre" }))).toThrow(
      SelectionOtherEventError,
    );
  });

  it("juge le plafond par adresse sur TOUTE la sélection, gardes déjà faites comprises", () => {
    const selection = opened();
    selection.hold(holdInput({ priced: [seats(3)] }));
    expect(() => selection.hold(holdInput({ priced: [seats(2)] }))).toThrow(
      SelectionAddressCapReached,
    );
    selection.hold(holdInput({ priced: [seats(1)] }));
    expect(selection.liveHolds.reduce((sum, hold) => sum + hold.count, 0)).toBe(4);
  });

  it("ajoute au plafond ce que l'adresse tient ailleurs, et ne compte pas une autre séance", () => {
    const selection = opened();
    selection.hold(holdInput({ sessionId: "s2", priced: [seats(4)] }));
    expect(() =>
      selection.hold(holdInput({ heldElsewhere: new Map([["t1", 3]]), priced: [seats(2)] })),
    ).toThrow(SelectionAddressCapReached);
    selection.hold(holdInput({ heldElsewhere: new Map([["t1", 3]]), priced: [seats(1)] }));
  });

  it("additionne les tranches d'un même tarif coupées par une marche", () => {
    const selection = opened();
    const sliced = [seats(2), seats(3, { unitPriceCents: 2000, priceRule: "step:x" })];
    expect(() => selection.hold(holdInput({ priced: sliced }))).toThrow(SelectionAddressCapReached);
  });

  it("rend une ligne une seule fois", () => {
    const selection = opened();
    const [hold] = selection.hold(holdInput());
    if (hold === undefined) throw new Error("garde attendue");
    expect(selection.release(hold.id, at(3))?.state).toBe("released");
    expect(selection.release(hold.id, at(4))).toBeNull();
    expect(selection.totalCents).toBe(0);
    expect(() => selection.release("inconnue", at(4))).toThrow(InvalidSelectionError);
  });

  it("échoit une seule fois, à l'échéance, en rendant toutes ses gardes", () => {
    const selection = opened();
    selection.hold(holdInput());
    selection.hold(holdInput({ priced: [seats(1, { ticketTypeId: "t2" })] }));
    expect(selection.expire(at(9))).toBeNull();
    const released = selection.expire(at(10));
    expect(released?.map(({ state }) => state)).toEqual(["released", "released"]);
    const snapshot = selection.snapshot();
    expect(snapshot.state).toBe("expired");
    expect(snapshot.expiredAt).toEqual(at(10));
    expect(snapshot.holds.every(({ state }) => state === "released")).toBe(true);
    expect(selection.expire(at(11))).toBeNull();
  });

  it("refuse tout geste après l'échéance, même avant le balayage", () => {
    const selection = opened();
    const [hold] = selection.hold(holdInput());
    if (hold === undefined) throw new Error("garde attendue");
    expect(() => selection.assertOpenAt(at(12))).toThrow(SelectionExpiredError);
    selection.expire(at(12));
    expect(() => selection.release(hold.id, at(13))).not.toThrow();
    expect(() => selection.hold(holdInput({ at: at(13) }))).toThrow(SelectionExpiredError);
  });

  it("ne se modifie plus en cours de paiement", () => {
    const paying = Selection.restore({ ...opened().snapshot(), state: "paying" });
    expect(() => paying.hold(holdInput())).toThrow(SelectionClosedError);
    expect(paying.expire(at(30))).toBeNull();
  });
});
