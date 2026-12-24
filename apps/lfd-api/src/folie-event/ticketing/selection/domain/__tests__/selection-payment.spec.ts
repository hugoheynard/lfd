import { TermsNotAcceptedError } from "../../../terms/domain/terms-errors.js";
import { Registrant } from "../../../registration/domain/registrant.js";
import { paidHoldsOf } from "../paid-holds.js";
import {
  BillingDetailsRequiredError,
  EmptySelectionError,
  SelectionClosedError,
  SelectionExpiredError,
} from "../selection-errors.js";
import { Selection } from "../selection.js";
import { ACCEPTED, ANA_ADDRESS } from "./billing-fixtures.js";
import { BillingDetails } from "../billing-details.js";

// Les dates ne se comparent qu'entre elles et à l'instant donné aux méthodes.
const OPENED = new Date("2026-03-01T10:00:00.000Z");
const MINUTE = 60_000;
const at = (minutes: number) => new Date(OPENED.getTime() + minutes * MINUTE);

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
    priced: [
      {
        ticketTypeId: "t1",
        count: 2,
        unitPriceCents: 1500,
        vatRatePercent: 5.5,
        priceRule: "base",
        floorCents: null,
      },
      {
        ticketTypeId: "t2",
        count: 1,
        unitPriceCents: 2000,
        vatRatePercent: 5.5,
        priceRule: "base",
        floorCents: null,
      },
    ],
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

describe("Selection — payer (plan-e4 § 5.3, § 13 point 1)", () => {
  it("engage les gardes et pose l'échéance du paiement quinze minutes après celle de la sélection", () => {
    const selection = holding();
    expect(selection.startPaying(at(5)).map(({ state }) => state)).toEqual(["paying", "paying"]);
    expect(selection.snapshot()).toMatchObject({ state: "paying", payingUntil: at(25) });
    expect(selection.totalCents).toBe(5000);
    expect(selection.isPaymentDueAt(at(24))).toBe(false);
    expect(selection.isPaymentDueAt(at(25))).toBe(true);
  });

  it("ne se paie qu'avant l'échéance, et une seule fois", () => {
    expect(() => holding().startPaying(at(10))).toThrow(SelectionExpiredError);
    const selection = holding();
    selection.startPaying(at(5));
    expect(() => selection.startPaying(at(6))).toThrow(SelectionClosedError);
  });

  it("refuse une sélection vide", () => {
    const empty = holding();
    for (const hold of empty.liveHolds) empty.release(hold.id, at(2));
    expect(() => empty.startPaying(at(3))).toThrow(EmptySelectionError);
  });

  it("en cours de paiement, la sélection n'échoit pas seule et ne rend rien", () => {
    const selection = holding();
    selection.startPaying(at(5));
    expect(selection.expire(at(30))).toBeNull();
    expect(selection.liveHolds).toHaveLength(2);
  });

  it("encaissée, ses gardes sont converties ; convertir une sélection qui ne paie pas ne fait rien", () => {
    const selection = holding();
    expect(selection.convert()).toBeNull();
    selection.startPaying(at(5));
    expect(selection.convert()?.map(({ state }) => state)).toEqual(["converted", "converted"]);
    expect(selection.snapshot().state).toBe("paid");
    expect(selection.liveHolds).toHaveLength(0);
    expect(selection.convert()).toBeNull();
  });

  it("abandonnée, ses gardes rendent leurs places à l'instant où elle échoit", () => {
    const selection = holding();
    selection.startPaying(at(5));
    const released = selection.abandonPayment(at(26));
    expect(released?.map(({ state, releasedAt }) => [state, releasedAt])).toEqual([
      ["released", at(26)],
      ["released", at(26)],
    ]);
    expect(selection.snapshot()).toMatchObject({ state: "expired", expiredAt: at(26) });
    expect(selection.abandonPayment(at(27))).toBeNull();
  });

  it("les gardes du paiement sont celles rendues par l'abandon, pas celles rendues avant de payer", () => {
    const selection = holding();
    const [first] = selection.liveHolds;
    selection.release(first?.id ?? "", at(2));
    expect(paidHoldsOf(selection.snapshot())).toEqual([]);
    selection.startPaying(at(5));
    selection.abandonPayment(at(26));
    expect(paidHoldsOf(selection.snapshot()).map(({ ticketTypeId }) => ticketTypeId)).toEqual([
      "t2",
    ]);
  });

  it("rouvre un paiement refusé avant toute intention : gardes held, plus d'échéance de paiement", () => {
    const selection = holding();
    selection.startPaying(at(5));
    expect(selection.reopenPayment()?.map(({ state }) => state)).toEqual(["held", "held"]);
    expect(selection.snapshot()).toMatchObject({ state: "open", payingUntil: null });
    expect(selection.reopenPayment()).toBeNull();
    expect(selection.startPaying(at(6)).length).toBe(2);
  });

  it("une place payante exige la case des conditions", () => {
    const selection = Selection.restore({ ...holding().snapshot(), terms: null });
    expect(() => selection.startPaying(at(5))).toThrow(TermsNotAcceptedError);
    selection.acceptTerms(ACCEPTED, at(5));
    expect(selection.startPaying(at(5))).toHaveLength(2);
  });

  it("une place payante sans adresse de facturation ne se paie pas ; donnée, elle se paie", () => {
    const selection = Selection.restore({ ...holding().snapshot(), billing: null });

    expect(() => selection.startPaying(at(5))).toThrow(BillingDetailsRequiredError);
    selection.giveBilling(BillingDetails.of(ANA_ADDRESS), at(5));
    selection.acceptTerms(ACCEPTED, at(5));
    expect(selection.startPaying(at(5))).toHaveLength(2);
    expect(() => selection.giveBilling(BillingDetails.of(ANA_ADDRESS), at(6))).toThrow(
      SelectionClosedError,
    );
  });
});
