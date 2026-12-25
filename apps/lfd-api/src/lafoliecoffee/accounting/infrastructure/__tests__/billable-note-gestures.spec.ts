import { lineTotalCents, pieces } from "@lfd/money";

import { Prisma } from "../../../../platform/database/client/client.js";
import { simulateInvoiceDossier } from "../../domain/services/invoice-dossier.js";
import {
  toBillableInvoiceOrder,
  type BillableInvoiceOrderRow,
} from "../billable-invoice-order.mapper.js";
import { NoteLineGestureUnreadableError } from "../invoice-note-line-gesture.js";

/**
 * **La facture d'un bon qui porte ses gestes commerciaux**
 * (`le-geste-commercial.md`, § 3) : 50 croissants « Printemps » (0,93 €
 * − 12 %), dont 10 offerts et 10 à −50 %. Les dates ne sont comparées à aucune
 * horloge.
 */

const CHAIN = 81_840;
const HALF = 40_920;
const totalOf = (unit: number, quantity: number) => lineTotalCents(unit, pieces(quantity));

type NoteLineRow = BillableInvoiceOrderRow["deliveryNotes"][number]["lines"][number];

function part(unit: number, quantity: number, gesture: Prisma.JsonValue = null): NoteLineRow {
  return {
    sku: "CRO",
    productName: "Croissant",
    unitPriceMillicents: unit,
    vatRate: new Prisma.Decimal("5.50"),
    quantity,
    saleUnit: "piece",
    lineTotalCents: totalOf(unit, quantity),
    pickupDiscountEligible: true,
    gesture,
    gift: null,
  };
}

const LINES = [
  part(CHAIN, 30),
  part(0, 10, { mode: "offered", chainUnitMillicents: CHAIN, reasonCode: "goodwill" }),
  part(HALF, 10, {
    mode: "percent",
    value: 5_000,
    chainUnitMillicents: CHAIN,
    reasonCode: "damaged_goods",
  }),
];

function row(lines: NoteLineRow[] = LINES): BillableInvoiceOrderRow {
  const ht = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const vat = Math.round(ht * 0.055);
  return {
    orderNumber: "ORD-548",
    createdAt: new Date("2026-12-10T08:00:00.000Z"),
    requestedDeliveryDate: null,
    discountCents: 0,
    discountPromotionId: null,
    discountAdjustment: null,
    discountLabel: null,
    discounts: [],
    supplementOf: null,
    gift: null,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: null,
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    vatShares: null,
    vatCents: 225,
    totalCents: 4_317,
    lines: [
      {
        sku: "CRO",
        productNameSnapshot: "Croissant",
        unitPriceMillicents: CHAIN,
        vatRate: new Prisma.Decimal("5.50"),
        quantity: 50,
        saleUnit: "piece",
        lineTotalCents: totalOf(CHAIN, 50),
        pickupDiscountEligible: true,
        giftOfferId: null,
        basePriceMillicents: 93_000,
        pricingSteps: [
          {
            stage: "promotion",
            ruleId: "p1",
            label: "Printemps",
            scope: null,
            resultMillicents: CHAIN,
            supersedes: [],
          },
        ],
        pricingFloored: false,
        pricingClampedToZero: false,
        pricingGesture: null,
      },
    ],
    billableDiscountCents: 0,
    billableVoucherDiscountCents: 0,
    billableDeliveryFeeCents: 0,
    billableLateFeeCents: 0,
    billableVatCents: vat,
    billableVatShares: [{ rate: 5.5, amountCents: vat }],
    billableTotalCents: ht + vat,
    shortfallDecisions: [],
    deliveryNoteCorrections: [{ id: "cor_1" }],
    deliveryNotes: [{ number: "BL-548-1", serviceDay: null, discounts: [], lines }],
  };
}

describe("la facture d'un bon qui porte ses gestes", () => {
  it("🔴 la promotion se lit au prix d'avant le geste, et la phrase est à la LIGNE", () => {
    const { invoice, differenceCents } = simulateInvoiceDossier([toBillableInvoiceOrder(row())]);

    expect(
      invoice.lines.map((line) => [
        line.quantityThousandths / 1_000,
        line.unitPriceMillicents,
        line.priceDiscount?.grossUnitPriceMillicents,
        line.priceDiscount?.labels,
        line.substitution?.phrase ?? null,
      ]),
    ).toEqual([
      [30, CHAIN, 93_000, ["Printemps"], null],
      [
        10,
        0,
        93_000,
        ["Printemps -12 %", "Geste commercial offert"],
        "Geste commercial sur ORD-548",
      ],
      [
        10,
        HALF,
        93_000,
        ["Printemps -12 %", "Geste commercial -50 %"],
        "Geste commercial sur ORD-548",
      ],
    ]);
    expect(differenceCents).toBe(0);
  });

  it("🔴 les articles au prix normal se regroupent avec ceux d'un autre bon, jamais un geste", () => {
    const other = { ...row([part(CHAIN, 20)]), orderNumber: "ORD-549" };
    const orders = [row(), other].map(toBillableInvoiceOrder);

    const { lines } = simulateInvoiceDossier(orders).invoice;

    expect(
      lines.map((line) => [line.quantityThousandths / 1_000, line.substitution === undefined]),
    ).toEqual([
      [50, true],
      [10, false],
      [10, false],
    ]);
  });

  it("le chemin du prix, à l'export, se termine par le geste", () => {
    const [, , halved] = toBillableInvoiceOrder(row()).lines;

    expect(halved?.priceTrace?.steps.map((step) => [step.stage, step.resultMillicents])).toEqual([
      ["promotion", CHAIN],
      ["geste", HALF],
    ]);
  });

  it("un geste illisible ne se facture pas en silence", () => {
    const broken = row([part(HALF, 10, { mode: "cadeau" })]);

    expect(() => toBillableInvoiceOrder(broken)).toThrow(NoteLineGestureUnreadableError);
  });
});
