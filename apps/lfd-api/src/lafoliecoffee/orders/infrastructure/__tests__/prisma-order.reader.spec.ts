import { NO_REFUNDS } from "../order-card-refund-readings.js";
import { toOrderView, type OrderRow } from "../prisma-order.reader.js";

/**
 * Plan L6 (`le-prix-d-un-panier.md`, § 8.2) : le « Total HT » d'une commande
 * se calcule ICI, par la règle du bon, sur les colonnes figées — l'écran le lit.
 */
function row(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: "ord_1",
    orderNumber: "ORD-1",
    status: "placed",
    paymentStatus: "not_required",
    settlementVenue: null,
    intendedSettlement: null,
    offerNature: null,
    requestedDeliveryDate: null,
    fulfillmentMethod: "pickup",
    deliveryAddressId: null,
    deliveryAddressSnapshot: null,
    pickupAddress: null,
    fulfillment: null,
    note: "",
    budgetCommitmentNumber: null,
    budgetCommitmentServiceCode: null,
    externalOrderNumber: null,
    subtotalCents: 10_000,
    discountCents: 1_000,
    discountAdjustment: null,
    discountLabel: null,
    voucherDiscountCents: 500,
    discountTtcCents: null,
    voucherTtcCents: null,
    deliveryFeeTtcCents: null,
    ttcByRate: null,
    deliveryFeeAdjustment: null,
    deliveryFeeCents: 300,
    freeDeliveryThresholdCents: null,
    freeDeliveryWaivedCents: null,
    freeDeliveryWaivedTtcCents: null,
    freeDeliveryPromotionId: null,
    freeDeliveryPromotionThresholdCents: null,
    freeDeliveryLabel: null,
    lateFeeCents: 200,
    lateFeeAdjustment: null,
    deliveryVatMode: null,
    vatCents: 495,
    vatShares: null,
    // Volontairement incohérent avec le reste : le HT ne s'en déduit pas.
    totalCents: 1,
    currency: "EUR",
    companyId: "co_1",
    company: { raisonSociale: "Hôtel des Trois Ponts" },
    placedBy: { firstName: "Ana", lastName: "Roux", email: "ana@example.test" },
    fromSubscriptionId: null,
    placedByStaffId: null,
    recurringDeltas: null,
    handoverToken: null,
    confirmedAt: null,
    readyAt: null,
    handedOverAt: null,
    createdAt: new Date(0),
    lines: [],
    discounts: [],
    ...overrides,
  };
}

describe("toOrderView — le HT du bon (L6)", () => {
  it("articles moins remise et bon, plus livraison et surtaxe — jamais total moins TVA", () => {
    expect(toOrderView(row(), NO_REFUNDS).pretaxCents).toBe(9_000);
  });

  it("les remises ne font pas descendre les articles sous zéro ; le port et la surtaxe restent", () => {
    const view = toOrderView(row({ subtotalCents: 1_000, discountCents: 800 }), NO_REFUNDS);

    expect(view.pretaxCents).toBe(500);
  });
});

/**
 * Plan M2, lot P1.c : les remboursements ne sont plus une relation — ils
 * viennent du bloc `card-payment`, et le cumul est celui de SA position (une
 * seule arithmétique), jamais recalculé ici depuis la liste.
 */
describe("toOrderView — les remboursements lus au bloc `card-payment` (P1.c)", () => {
  it("recopie la liste et le cumul tels que la lecture les rend", () => {
    const refunds = [
      {
        amountCents: 500,
        status: "succeeded" as const,
        refundedAt: "2030-01-10T09:00:00.000Z",
        source: "manual" as const,
      },
    ];

    const view = toOrderView(row(), { refunds, refundedCents: 700 });

    expect(view.refunds).toEqual(refunds);
    expect(view.refundedCents).toBe(700);
  });
});

describe("toOrderView — l'engagement budgétaire (P2)", () => {
  it("absent quand la commande n'en porte pas", () => {
    expect(toOrderView(row(), NO_REFUNDS).budgetCommitment).toBeUndefined();
  });

  it("le numéro et le code, l'un des deux pouvant manquer", () => {
    const view = toOrderView(
      row({ budgetCommitmentNumber: "1300012345", budgetCommitmentServiceCode: null }),
      NO_REFUNDS,
    );

    expect(view.budgetCommitment).toEqual({ number: "1300012345", serviceCode: "" });
  });
});

describe("toOrderView — la référence de commande du client (§ 2)", () => {
  it("absente quand la commande n'en porte pas", () => {
    expect(toOrderView(row(), NO_REFUNDS)).not.toHaveProperty("externalOrderNumber");
  });

  it("servie telle qu'elle est rangée", () => {
    const view = toOrderView(row({ externalOrderNumber: "PO-2026-0778" }), NO_REFUNDS);

    expect(view.externalOrderNumber).toBe("PO-2026-0778");
  });
});

/**
 * Doc `frais-et-livraison-offerte.md` : la vue sert aux documents la
 * livraison offerte — le barème, et le libellé de la promotion qui l'a
 * offerte —, sans toucher au frais facturé.
 */
describe("toOrderView — la livraison offerte", () => {
  const offered = {
    deliveryFeeCents: 0,
    freeDeliveryThresholdCents: 8_000,
    freeDeliveryWaivedCents: 2_400,
    freeDeliveryWaivedTtcCents: null,
  } as const;

  it("absente quand rien n'est offert", () => {
    expect(toOrderView(row(), NO_REFUNDS).freeDelivery).toBeUndefined();
  });

  it("offerte par le franco de la route : le barème, sans libellé", () => {
    const view = toOrderView(row(offered), NO_REFUNDS);

    expect(view.freeDelivery).toEqual({ waivedCents: 2_400, waivedTtcCents: null });
    expect(view.deliveryFeeCents).toBe(0);
  });

  it("offerte par une promotion : son libellé figé, jamais son identifiant", () => {
    const label = { fr: "Client fidèle", en: "Loyal customer", it: "Cliente fedele" };
    const view = toOrderView(
      row({
        ...offered,
        freeDeliveryThresholdCents: null,
        freeDeliveryPromotionId: "promo_1",
        freeDeliveryPromotionThresholdCents: 0,
        freeDeliveryLabel: label,
      }),
      NO_REFUNDS,
    );

    expect(view.freeDelivery).toEqual({ waivedCents: 2_400, waivedTtcCents: null, label });
  });
});

describe("la facture à part sur la vue", () => {
  const MENTION = { orderNumber: "CMD-12" };

  it("dite pour une commande au compte, absente sans elle", () => {
    const onAccount = row({ intendedSettlement: "account" });

    expect(toOrderView(onAccount, NO_REFUNDS, MENTION).separateInvoice).toEqual(MENTION);
    expect(toOrderView(onAccount, NO_REFUNDS)).not.toHaveProperty("separateInvoice");
  });

  it("tue pour une commande payée par carte", () => {
    const paid = row({ paymentStatus: "paid" });

    expect(toOrderView(paid, NO_REFUNDS, MENTION)).not.toHaveProperty("separateInvoice");
  });
});
