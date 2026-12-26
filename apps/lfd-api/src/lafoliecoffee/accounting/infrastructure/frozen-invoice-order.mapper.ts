import { lateFeeAdjustmentSchema, vatSharesSchema } from "@lfd/contracts";

import type { Prisma } from "../../../platform/database/client/client.js";
import {
  SUBSTITUTION_OF_SUPPLEMENT_SELECT,
  supplementGestureOriginOf,
  supplementOriginOf,
  supplementSubstitutionOf,
} from "../../orders/supplement/infrastructure/substitution-of-supplement.select.js";
import type {
  FrozenDeliveryVatMode,
  FrozenInvoiceOrder,
  FrozenInvoiceSubstitution,
  FrozenOrderVatShare,
} from "../domain/services/invoice-dossier.types.js";
import {
  INVOICE_ORDER_DISCOUNTS_SELECT,
  invoiceBasketDiscountsOf,
} from "./invoice-basket-discounts.columns.js";
import { warnedOfBasketDiscountFallback } from "./invoice-basket-discount-fallback.warning.js";
import {
  ORDER_LINE_PRICE_TRACE_SELECT,
  priceDiscountOfOrderLine,
  priceTraceOfOrderLine,
} from "./invoice-line-price-discount.columns.js";
import { INVOICE_GIFT_SELECT, orderedGiftLinesOf } from "./invoice-gift-lines.js";
import { invoiceLineSaleUnitOf } from "./invoice-sale-unit.column.js";

/** Le jour `AAAA-MM-JJ` d'une colonne `@db.Date`, lue à minuit UTC. */
const ISO_DAY_LENGTH = 10;

/**
 * Ce qu'un bon a figé pour sa facture — la sélection que lisent le dossier de
 * facturation ET la constitution d'un lot de prélèvement. Écrite une fois :
 * deux lectures du même bon qui divergeraient factureraient deux montants.
 */
export const FROZEN_INVOICE_ORDER_SELECT = {
  orderNumber: true,
  createdAt: true,
  requestedDeliveryDate: true,
  discountCents: true,
  // Les remises de panier, une par une (lot M5) : la table, sinon les colonnes.
  discountPromotionId: true,
  discountAdjustment: true,
  discountLabel: true,
  discounts: INVOICE_ORDER_DISCOUNTS_SELECT,
  voucherDiscountCents: true,
  deliveryFeeCents: true,
  deliveryVatMode: true,
  lateFeeCents: true,
  lateFeeAdjustment: true,
  vatShares: true,
  vatCents: true,
  totalCents: true,
  // Le complément : ce qu'il remplace, ou l'origine d'un article en plus, que
  // la facture nomme sous ses lignes (`plan-prix-du-remplacement.md`, § 2.3 bis).
  supplementOf: SUBSTITUTION_OF_SUPPLEMENT_SELECT,
  gift: INVOICE_GIFT_SELECT,
  lines: {
    orderBy: { id: "asc" },
    select: {
      sku: true,
      productNameSnapshot: true,
      unitPriceMillicents: true,
      vatRate: true,
      quantity: true,
      saleUnit: true,
      lineTotalCents: true,
      pickupDiscountEligible: true,
      giftOfferId: true,
      ...ORDER_LINE_PRICE_TRACE_SELECT,
    },
  },
} satisfies Prisma.OrderSelect;

type FrozenInvoiceOrderRow = Prisma.OrderGetPayload<{
  select: typeof FROZEN_INVOICE_ORDER_SELECT;
}>;

/** La ligne Prisma d'un bon → les entrées du simulateur de facture ; un repli de remise est journalisé. */
export function toFrozenInvoiceOrder(row: FrozenInvoiceOrderRow): FrozenInvoiceOrder {
  return warnedOfBasketDiscountFallback(frozenInvoiceOrderOf(row));
}

/** La même traduction, sans avertir : la base de la lecture facturable, qui avertit sur SON résultat. */
export function frozenInvoiceOrderOf(row: FrozenInvoiceOrderRow): FrozenInvoiceOrder {
  return {
    ...frozenInvoiceOrderWithoutLinesOf(row),
    lines: [
      ...row.lines
        .filter((line) => line.giftOfferId === null)
        .map((line) => frozenLineOf(row.orderNumber, line)),
      ...orderedGiftLinesOf(row),
    ],
  };
}

type OrderLineRow = FrozenInvoiceOrderRow["lines"][number];

function frozenLineOf(
  orderNumber: string,
  line: OrderLineRow,
): FrozenInvoiceOrder["lines"][number] {
  const priceDiscount = priceDiscountOfOrderLine(line);
  const priceTrace = priceTraceOfOrderLine(line);
  return {
    sku: line.sku,
    productNameSnapshot: line.productNameSnapshot,
    unitPriceMillicents: line.unitPriceMillicents,
    // Lu tel quel (« 5.50 ») : le domaine normalise, jamais l'adaptateur.
    vatRate: line.vatRate.toString(),
    quantity: line.quantity,
    saleUnit: invoiceLineSaleUnitOf(orderNumber, line.sku, line.saleUnit),
    lineTotalCents: line.lineTotalCents,
    pickupDiscountEligible: line.pickupDiscountEligible,
    ...(priceDiscount === undefined ? {} : { priceDiscount }),
    ...(priceTrace === undefined ? {} : { priceTrace }),
  };
}

function frozenInvoiceOrderWithoutLinesOf(
  row: FrozenInvoiceOrderRow,
): Omit<FrozenInvoiceOrder, "lines"> {
  const substitution = substitutionOf(row);
  const supplement = supplementOriginOf(row.supplementOf);
  const gesture = supplementGestureOriginOf(row.supplementOf);
  return {
    reference: row.orderNumber,
    ...(substitution === null ? {} : { substitution }),
    ...(supplement === null
      ? {}
      : { supplementOf: { originReference: supplement.originOrderNumber } }),
    ...(gesture === null ? {} : { gestureOn: { originReference: gesture.originOrderNumber } }),
    createdAt: row.createdAt,
    requestedDeliveryDate:
      row.requestedDeliveryDate?.toISOString().slice(0, ISO_DAY_LENGTH) ?? null,
    discountCents: row.discountCents,
    basketDiscounts: invoiceBasketDiscountsOf(row),
    voucherDiscountCents: row.voucherDiscountCents,
    deliveryFeeCents: row.deliveryFeeCents,
    deliveryVatMode: parseDeliveryVatMode(row.deliveryVatMode),
    lateFeeCents: row.lateFeeCents,
    lateFeeVatRate: parseLateFeeVatRate(row.lateFeeAdjustment),
    vatShares: parseVatShares(row.vatShares),
    vatCents: row.vatCents,
    totalCents: row.totalCents,
  };
}

/** Ce que le complément remplace ; `null` pour une commande qui n'en est pas un. */
function substitutionOf(row: FrozenInvoiceOrderRow): FrozenInvoiceSubstitution | null {
  const found = supplementSubstitutionOf(row.supplementOf);
  return found === null
    ? null
    : {
        originReference: found.originOrderNumber,
        replaced: found.replaced.map(({ productName, quantity, saleUnit }) => ({
          productName,
          quantity,
          saleUnit,
        })),
      };
}

/**
 * Tenu par un CHECK en base ; une autre valeur se lit comme `null` — taux
 * normal, ce que facturait tout bon d'avant le réglage.
 */
function parseDeliveryVatMode(value: string | null): FrozenDeliveryVatMode | null {
  return value === "standard" || value === "follows_goods" ? value : null;
}

/** Absent ou illisible : `null`, et le domaine arrête le dossier si le bon porte une surtaxe. */
function parseLateFeeVatRate(value: Prisma.JsonValue | null): number | null {
  const parsed = lateFeeAdjustmentSchema.safeParse(value);
  return parsed.success ? parsed.data.vatRatePercent : null;
}

/** Comme au relevé : validé, pas casté ; `null` envoie la TVA du bon en « non ventilée ». */
function parseVatShares(value: Prisma.JsonValue | null): readonly FrozenOrderVatShare[] | null {
  const parsed = vatSharesSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
