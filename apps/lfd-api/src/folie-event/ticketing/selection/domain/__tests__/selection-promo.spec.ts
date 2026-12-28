import type { PromoUseTerms } from "../../../promo/domain/promo-code.js";
import {
  PromoAlreadyAppliedError,
  PromoCodeMakesSelectionFreeError,
} from "../../../promo/domain/promo-errors.js";
import { Registrant } from "../../../registration/domain/registrant.js";
import { holdsAtPaidPrice } from "../promo-use.js";
import type { PricedSeats } from "../seat-hold.js";
import { SelectionClosedError, SelectionExpiredError } from "../selection-errors.js";
import { Selection } from "../selection.js";
import { ACCEPTED, ANA_ADDRESS } from "./billing-fixtures.js";
import { BillingDetails } from "../billing-details.js";

// Les dates ne se comparent qu'entre elles et à l'instant donné aux méthodes.
const OPENED = new Date("2026-03-01T10:00:00.000Z");
const MINUTE = 60_000;
const at = (minutes: number) => new Date(OPENED.getTime() + minutes * MINUTE);

const TWENTY_PERCENT: PromoUseTerms = {
  promoCodeId: "pc1",
  code: "NOEL",
  discount: { kind: "percent", percent: 20 },
  ticketTypeIds: ["t1"],
};

function seats(ticketTypeId: string, count: number, unit: number, floor: number | null) {
  const priced: PricedSeats = {
    ticketTypeId,
    count,
    unitPriceCents: unit,
    vatRatePercent: 5.5,
    priceRule: "base",
    floorCents: floor,
  };
  return priced;
}

function holding(): Selection {
  const selection = Selection.open({
    id: "sel1",
    secretHash: "hash",
    buyer: Registrant.of({ email: "ana@example.fr", name: "Ana", language: "fr" }),
    legalEntityId: "arcs",
    eventId: "e1",
    clientIpHash: "ip",
    holdMinutes: 10,
    latePaymentPolicy: "refund",
    at: OPENED,
  });
  let ids = 0;
  selection.hold({
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    // t1 : 2 places à 1999, plancher 1700 ; t2 : 1 place à 2000, que le code ne vise pas.
    priced: [seats("t1", 2, 1999, 1700), seats("t2", 1, 2000, null)],
    maxPerAddress: new Map(),
    heldElsewhere: new Map(),
    at: at(1),
    nextId: () => `h${String((ids += 1))}`,
  });
  // Une place payante se facture : l'adresse est donnée avant de payer.
  selection.giveBilling(BillingDetails.of(ANA_ADDRESS), at(1));
  selection.acceptTerms(ACCEPTED, at(1));
  return selection;
}

describe("Selection — un code posé (plan-e4 § 5.6)", () => {
  it("déduit la remise place par place, arrondie au centime inférieur, jamais sous le plancher", () => {
    const selection = holding();
    expect(selection.totalCents).toBe(2 * 1999 + 2000);
    expect(selection.applyPromo(TWENTY_PERCENT, "u1", at(2))).toBe(true);
    // 20 % de 1999 = 399,8 → 399 : 1600, sous le plancher 1700 → 1700.
    expect(selection.totalCents).toBe(2 * 1700 + 2000);
  });

  it("ouvre les tarifs visés, cachés compris, tant que l'utilisation tient", () => {
    const selection = holding();
    expect(selection.openedTicketTypeIds.size).toBe(0);
    selection.applyPromo({ ...TWENTY_PERCENT, ticketTypeIds: ["t1", "cache"] }, "u1", at(2));
    expect([...selection.openedTicketTypeIds]).toEqual(["t1", "cache"]);
    selection.expire(at(10));
    expect(selection.openedTicketTypeIds.size).toBe(0);
  });

  it("reposé, ne change rien ; un autre code est refusé", () => {
    const selection = holding();
    selection.applyPromo(TWENTY_PERCENT, "u1", at(2));
    expect(selection.applyPromo(TWENTY_PERCENT, "u2", at(3))).toBe(false);
    expect(() =>
      selection.applyPromo({ ...TWENTY_PERCENT, promoCodeId: "pc2", code: "ETE" }, "u3", at(3)),
    ).toThrow(PromoAlreadyAppliedError);
    expect(selection.snapshot().promo).toMatchObject({ id: "u1", state: "held" });
  });

  it("ne se pose que sur une sélection ouverte, avant l'échéance", () => {
    const late = holding();
    expect(() => late.applyPromo(TWENTY_PERCENT, "u1", at(10))).toThrow(SelectionExpiredError);
    const paying = holding();
    paying.startPaying(at(2));
    expect(() => paying.applyPromo(TWENTY_PERCENT, "u1", at(3))).toThrow(SelectionClosedError);
  });
});

describe("L'utilisation suit les gardes de sa sélection", () => {
  const stateOf = (selection: Selection) => selection.snapshot().promo?.state;

  it("payer, encaisser : held → paying → converted", () => {
    const selection = holding();
    selection.applyPromo(TWENTY_PERCENT, "u1", at(2));
    selection.startPaying(at(3));
    expect(stateOf(selection)).toBe("paying");
    selection.convert();
    expect(stateOf(selection)).toBe("converted");
  });

  it("payer puis rouvrir : paying → held", () => {
    const selection = holding();
    selection.applyPromo(TWENTY_PERCENT, "u1", at(2));
    selection.startPaying(at(3));
    selection.reopenPayment();
    expect(stateOf(selection)).toBe("held");
  });

  it("l'échéance rend l'utilisation, comme ses places", () => {
    const selection = holding();
    selection.applyPromo(TWENTY_PERCENT, "u1", at(2));
    selection.expire(at(10));
    expect(selection.snapshot().promo).toMatchObject({ state: "released", releasedAt: at(10) });
  });

  it("l'abandon du paiement la rend ; un paiement tardif qui reprend les places la reprend", () => {
    const selection = holding();
    selection.applyPromo(TWENTY_PERCENT, "u1", at(2));
    selection.startPaying(at(3));
    selection.abandonPayment(at(26));
    expect(stateOf(selection)).toBe("released");
    expect(selection.retakePromo()).toBe(true);
    expect(selection.snapshot().promo).toMatchObject({ state: "converted", releasedAt: null });
    expect(selection.retakePromo()).toBe(false);
  });

  it("les billets impriment le prix payé, même quand l'utilisation a été rendue puis reprise", () => {
    const selection = holding();
    selection.applyPromo({ ...TWENTY_PERCENT, ticketTypeIds: ["t1", "t2"] }, "u1", at(2));
    selection.startPaying(at(3));
    selection.abandonPayment(at(26));
    const { holds, promo } = selection.snapshot();
    expect(holdsAtPaidPrice(holds, promo).map(({ unitPriceCents }) => unitPriceCents)).toEqual([
      1700, 1600,
    ]);
  });
});

describe("Selection — un code ne rend aucune place payante gratuite (plan-e4, § 13)", () => {
  const ALL_OFF: PromoUseTerms = {
    promoCodeId: "pc2",
    code: "TOUT",
    discount: { kind: "amount", cents: 2000 },
    ticketTypeIds: ["t2"],
  };

  it("refuse la pose quand une place gardée tomberait à 0 €, et ne pose rien", () => {
    const selection = holding();
    expect(() => selection.applyPromo(ALL_OFF, "u1", at(2))).toThrow(
      PromoCodeMakesSelectionFreeError,
    );
    expect(selection.snapshot().promo).toBeNull();
    expect(selection.totalCents).toBe(2 * 1999 + 2000);
  });

  it("refuse une place gardée après coup que le code posé rendrait gratuite", () => {
    const selection = holding();
    selection.applyPromo({ ...ALL_OFF, ticketTypeIds: ["t3"] }, "u1", at(2));
    expect(() =>
      selection.hold({
        legalEntityId: "arcs",
        eventId: "e1",
        sessionId: "s1",
        priced: [seats("t3", 1, 1500, null)],
        maxPerAddress: new Map(),
        heldElsewhere: new Map(),
        at: at(3),
        nextId: () => "h9",
      }),
    ).toThrow(PromoCodeMakesSelectionFreeError);
  });
});
