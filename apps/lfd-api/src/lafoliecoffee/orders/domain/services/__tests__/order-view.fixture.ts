import type { OrderLineView, OrderView } from "@lfd/contracts";

/**
 * Une commande professionnelle retirée, et sa ligne — la matière commune aux
 * suites qui projettent une `OrderView` en feuille.
 */

export function line(overrides: Partial<OrderLineView> = {}): OrderLineView {
  return {
    sku: "PAT-ECLAIR",
    productName: "Éclair",
    unitPriceMillicents: 210_000,
    vatRate: 0.055,
    saleUnit: "piece",
    quantity: 4,
    lineTotalCents: 840,
    // Une commande PROFESSIONNELLE par défaut : rien de scellé côté taxe
    // comprise, donc le bon reste hors taxe — l'état d'avant R3 (2026-09-21).
    unitPriceTtcCents: null,
    lineTotalTtcCents: null,
    pricing: {
      basePriceMillicents: 250_000,
      // Consigné depuis le 2026-09-09 : `false` dit « la chaîne n'est pas
      // passée sous zéro », `null` dirait « on ne sait pas ».
      clampedToZero: false,
      steps: [
        {
          stage: "promotion",
          ruleId: "rule_42",
          label: "Promotion de rentrée",
          scope: null,
          resultMillicents: 210_000,
          supersedes: [],
        },
      ],
      floored: false,
      floorDecision: null,
      rejected: [],
      commitment: null,
    },
    allergens: null,
    ...overrides,
  };
}

export function order(overrides: Partial<OrderView> = {}): OrderView {
  return {
    id: "order_1",
    orderNumber: "ORD-4812",
    status: "placed",
    paymentStatus: "paid",
    settlement: "paid",
    requestedDeliveryDate: "2026-09-08",
    fulfillmentMethod: "pickup",
    deliveryAddressId: null,
    deliveryAddress: null,
    pickupAddress: {
      label: "Labo — Pantin",
      pays: "France",
      ligne1: "route de la Balme",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
    },
    pickupAddressId: "site_labo",
    fulfillment: {
      window: { value: null, source: "default" },
      contact: { value: null, source: "default" },
      signatureRequired: { value: false, source: "default" },
    },
    note: "",
    subtotalCents: 128_460,
    discountCents: 12_846,
    discountAdjustment: null,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    // Retrait : aucun frais de zone, donc aucun barème à figer.
    deliveryFeeAdjustment: null,
    lateFeeAdjustment: null,
    deliveryVatMode: null,
    lateFeeCents: 0,
    pretaxCents: 115_614,
    vatCents: 6_360,
    vatShares: [{ rate: 5.5, amountCents: 6_360 }],
    totalCents: 121_974,
    currency: "EUR",
    customerLabel: "Hôtel des Trois Ponts",
    companyId: "cmp_1",
    fromSubscriptionId: null,
    origin: "self_service",
    placedByStaffId: null,
    recurringDeltas: null,
    placedAt: "2026-09-07T06:00:00.000Z",
    lines: [line()],
    handoverToken: "tok_secret_42",
    confirmedAt: null,
    readyAt: null,
    handedOverAt: null,
    refunds: [],
    refundedCents: 0,
    ...overrides,
  };
}
