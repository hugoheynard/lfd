import { toCustomerOrder } from "../order.js";
import { exposedHandoverToken, isSettled } from "../order-settlement.values.js";
import type { OrderView } from "../order.js";

/**
 * **Le mur entre la commande du comptoir et celle du client.**
 *
 * `POST /orders/quote` était rétrécie depuis le 2026-09-09 ; `GET /orders/mine`,
 * `GET /orders/:id` et `GET /companies/:id/orders` ne l'étaient pas, et
 * servaient la trace figée **entière** — l'identifiant de chaque règle, nos
 * étages, et `floorDecision`, c'est-à-dire la marge avec les preuves qui l'ont
 * ouverte (R27).
 *
 * Ces cas portent sur les **CLÉS**, jamais sur des absences une à une : un champ
 * ajouté demain à la vue staff passerait entre les mailles d'une liste
 * d'absences, il ne passe pas entre celles d'un jeu de clés exact.
 *
 * ⚠️ Les dates de la fixture sont absolues, et c'est le cas prévu par
 * l'exception : `toCustomerOrder` ne les compare à rien, surtout pas à
 * l'horloge — il les recopie.
 */
const STAFF_ORDER: OrderView = {
  id: "ord_1",
  orderNumber: "C-2026-0001",
  status: "confirmed",
  paymentStatus: "paid",
  settlement: "paid",
  requestedDeliveryDate: "2026-03-02",
  fulfillmentMethod: "pickup",
  deliveryAddressId: null,
  deliveryAddress: null,
  pickupAddress: null,
  pickupAddressId: null,
  fulfillment: {
    window: { value: null, source: "default" },
    contact: { value: null, source: "default" },
    signatureRequired: { value: false, source: "default" },
  },
  note: "",
  subtotalCents: 2_160,
  discountCents: 0,
  discountAdjustment: null,
  voucherDiscountCents: 0,
  deliveryFeeCents: 0,
  deliveryFeeAdjustment: null,
  lateFeeCents: 0,
  lateFeeAdjustment: null,
  deliveryVatMode: "follows_goods",
  vatCents: 118,
  vatShares: null,
  pretaxCents: 2_160,
  totalCents: 2_278,
  currency: "EUR",
  customerLabel: "Hôtel des Cimes",
  companyId: "cmp_1",
  fromSubscriptionId: null,
  origin: "self_service",
  placedByStaffId: null,
  recurringDeltas: null,
  placedAt: "2026-03-01T08:00:00.000Z",
  lines: [
    {
      sku: "VIE-001",
      productName: "Croissant",
      unitPriceMillicents: 180_000,
      vatRate: 5.5,
      quantity: 12,
      lineTotalCents: 2_160,
      pricing: {
        basePriceMillicents: 200_000,
        steps: [
          {
            stage: "promotion",
            ruleId: "promo_hiver",
            label: "Promotion d'hiver",
            scope: null,
            resultMillicents: 180_000,
            supersedes: [{ ruleId: "promo_gc", label: "Promo grands comptes −20 %" }],
          },
        ],
        floored: true,
        clampedToZero: false,
        floorDecision: {
          tier: "hard",
          floorMillicents: 150_000,
          observedVolumeRatioBp: null,
          quantityMet: true,
          volumeMet: false,
        },
        commitment: {
          commitmentId: "eng_1",
          promisedQuantity: 10_000,
          cumulativeQuantity: 1_200,
          retainedQuantity: 10_000,
        },
      },
      allergens: null,
    },
  ],
  handoverToken: "tok_1",
  confirmedAt: "2026-03-01T09:00:00.000Z",
  readyAt: null,
  handedOverAt: null,
  refunds: [
    {
      amountCents: 500,
      status: "succeeded",
      refundedAt: "2026-03-02T09:00:00.000Z",
      source: "provider",
    },
    {
      amountCents: 300,
      status: "pending",
      refundedAt: "2026-03-03T09:00:00.000Z",
      source: "provider",
    },
  ],
  refundedCents: 500,
};

describe("toCustomerOrder", () => {
  it("ne laisse de la trace que ce qui explique le prix payé", () => {
    const trace = toCustomerOrder(STAFF_ORDER).lines[0]?.pricing;

    expect(Object.keys(trace ?? {}).sort()).toEqual(["basePriceMillicents", "floored", "steps"]);
  });

  /**
   * Le même fait, dit par les noms : quand ce test rougit, le message nomme le
   * champ qui fuit au lieu de montrer deux listes à comparer à l'œil.
   */
  it.each([
    // La clé de nos règles, et le nom de nos étages.
    "ruleId",
    "stage",
    "scope",
    // Le prix intermédiaire de chaque passe.
    "resultMillicents",
    // 🔴 Le libellé commercial des promotions que ce client n'a PAS eues.
    "supersedes",
  ])("ne rend pas « %s » sur un étage", (field) => {
    expect(toCustomerOrder(STAFF_ORDER).lines[0]?.pricing?.steps[0]).not.toHaveProperty(field);
  });

  it.each([
    // 🔴 Le plancher, c'est-à-dire la marge, et les preuves qui l'ont ouvert.
    "floorDecision",
    // Un fait de moteur : la chaîne est passée sous zéro.
    "clampedToZero",
    // Les chiffres du client lui-même — mais aucun écran ne les lit, et
    // l'engagement de volume n'a pas d'écran du tout (R6).
    "commitment",
  ])("ne rend pas « %s » sur la trace", (field) => {
    expect(toCustomerOrder(STAFF_ORDER).lines[0]?.pricing).not.toHaveProperty(field);
  });

  it("garde le libellé de chaque étage, le tarif d'entrée et la pastille de plancher", () => {
    // Rétrécir n'est utile que si le client garde de quoi comprendre sa facture :
    // ce qu'il a payé, ce que ça valait au rayon, et pourquoi l'écart.
    const trace = toCustomerOrder(STAFF_ORDER).lines[0]?.pricing;

    expect(trace).toEqual({
      basePriceMillicents: 200_000,
      steps: [{ label: "Promotion d'hiver" }],
      floored: true,
    });
  });

  it("🔴 ne nomme pas une baisse de mercuriale : seules les promotions se nomment", () => {
    // Décision de Hugo (2026-11-02) : une baisse qui ne vient pas d'une
    // promotion n'a aucune mention chez le client.
    const [line] = STAFF_ORDER.lines;
    if (line?.pricing == null) {
      throw new Error("fixture sans trace");
    }
    const [promotion] = line.pricing.steps;
    if (promotion === undefined) {
      throw new Error("fixture sans étape");
    }
    const negotiated = {
      ...promotion,
      stage: "mercuriale" as const,
      ruleId: "merc_dupont",
      label: "Mercuriale Café Dupont",
    };
    const order = {
      ...STAFF_ORDER,
      lines: [{ ...line, pricing: { ...line.pricing, steps: [negotiated, promotion] } }],
    };

    expect(toCustomerOrder(order).lines[0]?.pricing?.steps).toEqual([
      { label: "Promotion d'hiver" },
    ]);
  });

  it("recopie le reste de la commande à l'identique", () => {
    // Le premier niveau n'a jamais été le sujet : chacun de ses champs a été
    // décidé pour le client. Ce cas fige ce jeu de clés — un champ staff ajouté
    // demain au mapper le fait rougir, ce qui est tout ce qu'on lui demande.
    const order = toCustomerOrder(STAFF_ORDER);

    // `refunds` est le SEUL champ du premier niveau que le client ne reçoit
    // pas (lot R1) : le détail des remboursements — en attente, échoués — ne
    // lui dit rien d'utile ; il lit le cumul réussi.
    const staffKeys = Object.keys(STAFF_ORDER).filter((key) => key !== "refunds");
    expect(Object.keys(order).sort()).toEqual(staffKeys.sort());
    expect(order.refundedCents).toBe(500);
    expect(order.totalCents).toBe(2_278);
    expect(order.lines[0]?.lineTotalCents).toBe(2_160);
  });

  it("laisse passer l'assiette de la remise de retrait et la marque d'une ligne exclue (lot C)", () => {
    const base = { eligibleHtCents: 1_000, eligibleTtcCents: null, excludedSkus: ["TAS"] };
    const firstLine = STAFF_ORDER.lines[0];
    if (firstLine === undefined) {
      throw new Error("la commande de référence a une ligne");
    }
    const order = toCustomerOrder({
      ...STAFF_ORDER,
      pickupDiscountBase: base,
      lines: [{ ...firstLine, pickupDiscountEligible: false }],
    });

    expect(order.pickupDiscountBase).toEqual(base);
    expect(order.lines[0]?.pickupDiscountEligible).toBe(false);
  });

  /** 2026-11-01 : « Mes commandes » nomme une remise seule par sa promotion. */
  it("laisse passer le libellé figé de la remise, et l'omet quand il manque", () => {
    const label = { fr: "Folie Coffee", en: "Folie Coffee", it: "Folie Coffee" };
    expect(toCustomerOrder({ ...STAFF_ORDER, discountLabel: label }).discountLabel).toEqual(label);
    expect(toCustomerOrder(STAFF_ORDER)).not.toHaveProperty("discountLabel");
  });

  it("laisse passer la livraison offerte, et l'omet quand rien n'est offert", () => {
    const free = { waivedCents: 1_500, waivedTtcCents: null };
    expect(toCustomerOrder({ ...STAFF_ORDER, freeDelivery: free }).freeDelivery).toEqual(free);
    expect(toCustomerOrder(STAFF_ORDER)).not.toHaveProperty("freeDelivery");
  });

  it("n'ajoute aucune clé quand rien n'est exclu", () => {
    const order = toCustomerOrder(STAFF_ORDER);

    expect(order).not.toHaveProperty("pickupDiscountBase");
    expect(order.lines[0]).not.toHaveProperty("pickupDiscountEligible");
  });
});

/**
 * Régression : une commande carte « À régler » montrait son QR de retrait dans
 * le suivi du client — le jeton est émis à la passation, avant le paiement
 * (constaté en production le 2026-10-09).
 */
describe("le jeton de retrait n'est servi qu'à une commande réglée", () => {
  it.each(["pending", "failed", "refunded"] as const)(
    "ne sert pas le jeton d'une commande « %s »",
    (paymentStatus) => {
      expect(toCustomerOrder({ ...STAFF_ORDER, paymentStatus }).handoverToken).toBeNull();
    },
  );

  it.each(["paid", "not_required"] as const)(
    "sert le jeton d'une commande « %s »",
    (paymentStatus) => {
      expect(toCustomerOrder({ ...STAFF_ORDER, paymentStatus }).handoverToken).toBe("tok_1");
    },
  );

  it("ne fabrique pas de jeton là où la commande n'en a pas", () => {
    expect(exposedHandoverToken({ paymentStatus: "paid", handoverToken: null })).toBeNull();
  });
});

describe("isSettled", () => {
  it.each([
    ["paid", true],
    ["not_required", true],
    ["pending", false],
    ["failed", false],
    ["refunded", false],
  ] as const)("« %s » réglée : %s", (paymentStatus, expected) => {
    expect(isSettled(paymentStatus)).toBe(expected);
  });
});

describe("l'engagement budgétaire (plan clients publics, § 6 quater)", () => {
  it("recopie l'engagement budgétaire quand la commande en porte un, et rien sinon", () => {
    const budgetCommitment = { number: "1300012345", serviceCode: "SRV-01" };
    expect(toCustomerOrder({ ...STAFF_ORDER, budgetCommitment }).budgetCommitment).toEqual(
      budgetCommitment,
    );
    expect("budgetCommitment" in toCustomerOrder(STAFF_ORDER)).toBe(false);
  });
});

describe("toCustomerOrder — facturée hors de l'application", () => {
  const served = toCustomerOrder({
    ...STAFF_ORDER,
    paymentStatus: "not_required",
    settlement: "billed_outside",
    discountCents: 300,
    freeDelivery: { waivedCents: 800, waivedTtcCents: 960 },
  });

  it("🔴 aucun de nos montants ne sort, ni en total, ni en ligne, ni en trace", () => {
    const amounts = Object.entries(served).filter(
      ([key, value]) => key.endsWith("Cents") && value !== 0,
    );
    expect(amounts).toEqual([]);
    expect(served.lines).toEqual([
      {
        sku: "VIE-001",
        productName: "Croissant",
        unitPriceMillicents: 0,
        vatRate: 5.5,
        quantity: 12,
        lineTotalCents: 0,
        pricing: null,
        allergens: null,
      },
    ]);
    expect(served).not.toHaveProperty("freeDelivery");
    expect(served).not.toHaveProperty("ttcByRate");
  });

  it("garde ce que le client doit savoir : le régime, l'état, le code de retrait", () => {
    expect(served).toMatchObject({
      settlement: "billed_outside",
      status: STAFF_ORDER.status,
      requestedDeliveryDate: STAFF_ORDER.requestedDeliveryDate,
      handoverToken: "tok_1",
    });
  });

  it("un écran déjà en ligne reçoit les mêmes champs obligatoires", () => {
    const usual = Object.keys(toCustomerOrder(STAFF_ORDER));
    expect(usual.filter((key) => !(key in served))).toEqual([]);
  });
});
