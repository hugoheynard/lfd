import { issueInput } from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { guarded } from "./guarded-fixtures.js";
import { InvoiceOrdersPretaxMismatchError } from "../../../../../invoicing/invoice/domain/errors/invoice-errors.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import type { FrozenInvoiceOrder } from "../invoice-dossier.types.js";
import { invoiceFromDossier } from "../invoice-from-dossier.js";
import { inconsistentOrders, orderPretaxCents } from "../invoice-order-consistency.js";
import { frozenBon, goodsLine } from "./per-order-cycle-fixtures.js";

/**
 * **Le HT d'un bon tel que la facture le compte** (§ 5 de la doc
 * `reference-de-commande-du-client.md`) : une seule arithmétique, celle qui
 * fait la base imposable, et l'égalité Σ HT des bons = base imposable tenue
 * par `Invoice.issue`. Aucune date n'est comparée à l'horloge.
 */

const BREAD = 5.5;
const DRINK = 20;

/** Un bon sans geste : ses lignes seules. */
const plain = frozenBon({
  reference: "ORD-PLAIN",
  lines: [goodsLine("PAIN", BREAD, 1_000), goodsLine("JUS", DRINK, 500)],
});

/** Une remise de panier sur le pain seul, la boisson exclue. */
const basketDiscount = frozenBon({
  reference: "ORD-REMISE",
  lines: [goodsLine("PAIN", BREAD, 2_333), goodsLine("JUS", DRINK, 1_001, true)],
  pickupDiscountCents: 467,
});

/** Le port qui suit la marchandise. */
const followingDelivery = frozenBon({
  reference: "ORD-PORT-SUIT",
  lines: [goodsLine("PAIN", BREAD, 1_111), goodsLine("JUS", DRINK, 777)],
  deliveryFeeCents: 333,
  deliveryVatMode: "follows_goods",
});

/** Le port au taux normal. */
const standardDelivery = frozenBon({
  reference: "ORD-PORT",
  lines: [goodsLine("JUS", DRINK, 3_001)],
  deliveryFeeCents: 250,
  deliveryVatMode: "standard",
});

/** Un bon de fidélité, déduit après la remise. */
const voucher = frozenBon({
  reference: "ORD-BON-ACHAT",
  lines: [goodsLine("PAIN", BREAD, 2_000), goodsLine("FLAN", 10, 600)],
  voucherCents: 150,
});

/** La surtaxe de retard, sur son taux. */
const LATE_FEE = 200;
const lateFee: FrozenInvoiceOrder = {
  ...frozenBon({ reference: "ORD-RETARD", lines: [goodsLine("PAIN", BREAD, 1_500)] }),
  lateFeeCents: LATE_FEE,
  lateFeeVatRate: DRINK,
};

/** Un complément de remplacement, ramené au prix commandé par sa remise de plafond. */
const CEILING = 40;
const replacement: FrozenInvoiceOrder = {
  ...frozenBon({
    reference: "CMD-REMPLACEMENT",
    lines: [goodsLine("PAC", BREAD, 100), goodsLine("CHA", BREAD, 100)],
    pickupDiscountCents: CEILING,
  }),
  basketDiscounts: [
    {
      promotionId: null,
      kind: "ceiling",
      label: "Ramené au prix de l'article remplacé",
      parts: [{ rate: BREAD, amountCents: CEILING }],
    },
  ],
  substitution: {
    originReference: "ORD-PLAIN",
    replaced: [{ productName: "Croissant", quantity: 2, saleUnit: "piece" }],
  },
};

/** Un complément « article en plus ». */
const extraArticle: FrozenInvoiceOrder = {
  ...frozenBon({ reference: "CMD-EN-PLUS", lines: [goodsLine("CRO", BREAD, 100)] }),
  supplementOf: { originReference: "ORD-PLAIN" },
};

/** Un bon offert : la remise couvre tout le panier. */
const offered = frozenBon({
  reference: "ORD-OFFERT",
  lines: [goodsLine("CRO", BREAD, 300)],
  pickupDiscountCents: 300,
});

/** Deux promotions de panier cumulées, aux parts figées. */
const cumulated: FrozenInvoiceOrder = {
  ...frozenBon({
    reference: "ORD-CUMUL",
    lines: [goodsLine("PAIN", BREAD, 1_000), goodsLine("JUS", DRINK, 500)],
    pickupDiscountCents: 195,
  }),
  basketDiscounts: [
    {
      promotionId: "promo_retrait",
      label: "Retrait -10 %",
      parts: [
        { rate: BREAD, amountCents: 100 },
        { rate: DRINK, amountCents: 50 },
      ],
    },
    {
      promotionId: "promo_pain",
      label: "Fidélité pain",
      parts: [{ rate: BREAD, amountCents: 45 }],
    },
  ],
};

const ALL: readonly FrozenInvoiceOrder[] = [
  plain,
  basketDiscount,
  followingDelivery,
  standardDelivery,
  voucher,
  lateFee,
  replacement,
  extraArticle,
  offered,
  cumulated,
];

describe("orderPretaxCents — le HT d'un bon, du calcul qui facture", () => {
  it.each([
    ["sans geste", plain, 1_500],
    ["une remise de panier bornée à ses lignes éligibles", basketDiscount, 2_333 + 1_001 - 467],
    ["le port qui suit la marchandise", followingDelivery, 1_111 + 777 + 333],
    ["le port au taux normal", standardDelivery, 3_001 + 250],
    ["un bon d'achat", voucher, 2_000 + 600 - 150],
    ["la surtaxe de retard", lateFee, 1_500 + LATE_FEE],
    ["un complément de remplacement", replacement, 200 - CEILING],
    ["un complément « article en plus »", extraArticle, 100],
    ["un bon offert, à zéro", offered, 0],
    ["deux promotions cumulées", cumulated, 1_500 - 195],
  ])("%s", (_case, bon, expected) => {
    expect(orderPretaxCents(bon)).toBe(expected);
  });

  it("le total recomposé d'un bon en reste la somme avec sa TVA : aucun bon cohérent n'est signalé", () => {
    expect(inconsistentOrders([plain, basketDiscount, followingDelivery, voucher])).toEqual([]);
  });
});

describe("Σ des HT des bons = la base imposable de leur facture", () => {
  it("sur un dossier qui porte tous les gestes à la fois", () => {
    const { invoice } = simulateInvoiceDossier(ALL);
    const sum = ALL.reduce((total, bon) => total + orderPretaxCents(bon), 0);

    expect(sum).toBe(invoice.vat.taxableBaseCents);
  });

  it.each(ALL.map((bon) => [bon.reference, bon] as const))(
    "%s, seul sur sa facture",
    (_reference, bon) => {
      expect(orderPretaxCents(bon)).toBe(
        simulateInvoiceDossier([bon]).invoice.vat.taxableBaseCents,
      );
    },
  );
});

describe("Invoice.issue — l'égalité est un invariant d'émission", () => {
  const { invoice: computed } = simulateInvoiceDossier(ALL);
  const issue = (pretaxOf: (bon: FrozenInvoiceOrder, index: number) => number | undefined) => {
    const { lines: _lines, vat: _vat, orders: _orders, ...input } = issueInput();
    return invoiceFromDossier({
      ...input,
      orders: guarded(
        ALL.map((bon, index) => {
          const pretaxCents = pretaxOf(bon, index);
          return {
            orderId: `o_${String(index)}`,
            reference: bon.reference,
            receivedOn: "2026-09-12",
            ...(pretaxCents === undefined ? {} : { pretaxCents }),
          };
        }),
      ),
      computed,
    });
  };

  it("émet la pièce dont chaque bon porte son HT, et le fige", () => {
    const state = issue((bon) => orderPretaxCents(bon)).toState();

    expect(state.orders.map((order) => order.pretaxCents)).toEqual(ALL.map(orderPretaxCents));
  });

  it("refuse, nommé, une somme qui ne retombe pas sur la base", () => {
    const off = () => issue((bon, index) => orderPretaxCents(bon) + (index === 0 ? 1 : 0));

    expect(off).toThrow(InvoiceOrdersPretaxMismatchError);
    expect(off).toThrow(
      `la somme des HT de ses bons (${String(computed.vat.taxableBaseCents + 1)} c) ne vaut pas sa base imposable`,
    );
  });

  it("refuse un bon sans HT : le manque compte comme un écart", () => {
    const missing = () => issue((bon, index) => (index === 3 ? undefined : orderPretaxCents(bon)));

    expect(missing).toThrow(InvoiceOrdersPretaxMismatchError);
    expect(missing).toThrow("un de ses bons n'a pas de HT");
  });
});
