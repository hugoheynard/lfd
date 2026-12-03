import {
  ACCOUNT_ORDER_GUARDS,
  CARD_ORDER_GUARDS,
  guardOrders,
  type AccountOrderGuardFacts,
  type CitedOrder,
} from "../guarded-order-references.js";

/**
 * **Les gardes de bons, une fois par chemin** (`plan-bloc-invoicing.md`,
 * § 3.3) : les bons au compte jugent livré, soldé, pointé et rattrapage en
 * attente ; la facture carte, livré seulement. Les pièces citées sortent
 * sans les faits des gardes. Les dates ne sont comparées à aucune horloge.
 */

const PROPOSED = new Date("2026-03-04T08:00:00.000Z");
const CLEAR: AccountOrderGuardFacts = {
  unsettled: false,
  notPointed: false,
  adjustmentPendingSince: null,
};

function cited(reference: string, receivedOn: string | null = "2026-03-03"): CitedOrder {
  return { orderId: `o_${reference}`, reference, receivedOn };
}

describe("guardOrders — le chemin des bons au compte", () => {
  it("rien ne retient : aucun manque, les pièces citées telles quelles", () => {
    const guarded = guardOrders([{ cited: cited("ORD-1"), facts: CLEAR }], ACCOUNT_ORDER_GUARDS);

    expect(guarded.blockers).toEqual([]);
    expect(guarded.cited).toEqual([cited("ORD-1")]);
    // La pièce citée ne porte pas la commande : `invoice_order` la range (§ 3.5).
    expect(guarded.references).toEqual([{ reference: "ORD-1", receivedOn: "2026-03-03" }]);
  });

  it("🔴 juge les quatre gardes, dans l'ordre de l'émission", () => {
    const guarded = guardOrders(
      [
        { cited: cited("ORD-1", null), facts: CLEAR },
        { cited: cited("ORD-2"), facts: { ...CLEAR, unsettled: true } },
        { cited: cited("ORD-3"), facts: { ...CLEAR, notPointed: true } },
        { cited: cited("ORD-4"), facts: { ...CLEAR, adjustmentPendingSince: PROPOSED } },
      ],
      ACCOUNT_ORDER_GUARDS,
    );

    expect(guarded.blockers.map((blocker) => blocker.code)).toEqual([
      "order_delivery_unknown",
      "order_unsettled",
      "order_not_pointed",
      "adjustment_pending",
    ]);
  });

  it("les pièces citées ne portent aucun fait de garde", () => {
    const guarded = guardOrders(
      [{ cited: cited("ORD-1"), facts: { ...CLEAR, notPointed: true } }],
      ACCOUNT_ORDER_GUARDS,
    );

    expect(Object.keys(guarded.cited[0] ?? {}).sort()).toEqual([
      "orderId",
      "receivedOn",
      "reference",
    ]);
  });
});

describe("guardOrders — le chemin de la facture carte", () => {
  it("🔴 ne juge que la date de livraison", () => {
    expect(guardOrders([{ cited: cited("ORD-1"), facts: {} }], CARD_ORDER_GUARDS).blockers).toEqual(
      [],
    );
    expect(
      guardOrders([{ cited: cited("ORD-1", null), facts: {} }], CARD_ORDER_GUARDS).blockers.map(
        (blocker) => blocker.code,
      ),
    ).toEqual(["order_delivery_unknown"]);
  });
});
