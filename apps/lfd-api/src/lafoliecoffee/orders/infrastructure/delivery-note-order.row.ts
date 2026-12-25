import type {
  DeliveryNoteOrder,
  DeliveryNoteOrderLine,
  DeliveryNoteOrderTtcTerms,
} from "../domain/ports/order-lines-for-delivery-note.js";
import {
  FrozenAdjustmentUnreadableError,
  ttcByRateOf,
  vatMethodOf,
} from "./order-money-columns.js";
import {
  ORDER_LINE_OPTIONS_SELECT,
  optionChoicesOf,
  orderLineSaleUnitOf,
  type OrderLineOptionRow,
} from "./order-line-row.js";
import type { Prisma } from "../../../platform/database/client/client.js";

/**
 * Ce que le bon de livraison recopie des lignes d'une commande — une seule
 * sélection pour la prévision (E1), le suivi et le réconciliateur (E2) : les
 * trois recopient la même forme. Lignes par identifiant : l'ordre des lignes.
 */
export const DELIVERY_NOTE_LINE_SELECT = {
  orderBy: { id: "asc" },
  select: {
    sku: true,
    productNameSnapshot: true,
    unitPriceMillicents: true,
    vatRate: true,
    quantity: true,
    saleUnit: true,
    lineTotalCents: true,
    unitPriceTtcCents: true,
    lineTotalTtcCents: true,
    pickupDiscountEligible: true,
    // La marque d'un cadeau rangé parmi les lignes.
    giftOfferId: true,
    options: ORDER_LINE_OPTIONS_SELECT,
  },
} as const;

/** Le cadeau rangé à part : le bon en fait une ligne à lui, offerte. */
export const DELIVERY_NOTE_GIFT_SELECT = {
  select: { sku: true, productNameSnapshot: true, vatRate: true, quantity: true },
} as const;

/** Les totaux d'en-tête que le BL recopie (plan E4a, § 1 et § 4). */
export const DELIVERY_NOTE_TERMS_SELECT = {
  id: true,
  orderNumber: true,
  subtotalCents: true,
  discountCents: true,
  voucherDiscountCents: true,
  deliveryFeeCents: true,
  deliveryVatMode: true,
  lateFeeCents: true,
  lateFeeAdjustment: true,
  vatShares: true,
  vatCents: true,
  totalCents: true,
  vatMethod: true,
  discountTtcCents: true,
  voucherTtcCents: true,
  deliveryFeeTtcCents: true,
  ttcByRate: true,
} as const;

export interface DeliveryNoteOrderRow {
  readonly id: string;
  readonly orderNumber: string;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly voucherDiscountCents: number;
  readonly deliveryFeeCents: number;
  readonly deliveryVatMode: string | null;
  readonly lateFeeCents: number;
  readonly lateFeeAdjustment: Prisma.JsonValue;
  readonly vatShares: Prisma.JsonValue;
  readonly vatCents: number;
  readonly totalCents: number;
  readonly vatMethod: string;
  readonly discountTtcCents: number | null;
  readonly voucherTtcCents: number | null;
  readonly deliveryFeeTtcCents: number | null;
  readonly ttcByRate: Prisma.JsonValue;
  readonly lines: readonly {
    readonly sku: string;
    readonly productNameSnapshot: string;
    readonly unitPriceMillicents: number;
    readonly vatRate: { toNumber(): number };
    readonly quantity: number;
    readonly saleUnit: string;
    readonly lineTotalCents: number;
    readonly unitPriceTtcCents: number | null;
    readonly lineTotalTtcCents: number | null;
    readonly pickupDiscountEligible: boolean;
    readonly giftOfferId: string | null;
    readonly options: readonly OrderLineOptionRow[];
  }[];
  readonly gift: DeliveryNoteGiftRow | null;
}

interface DeliveryNoteGiftRow {
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly vatRate: { toNumber(): number };
  readonly quantity: number;
}

/** Ligne → commande vue du BL ; les colonnes JSON passent telles quelles. */
export function toDeliveryNoteOrder(row: DeliveryNoteOrderRow): DeliveryNoteOrder {
  return {
    orderId: row.id,
    orderNumber: row.orderNumber,
    // Les payées d'abord, la ligne offerte en dernier : le bon sert dans cet ordre.
    lines: [...row.lines.map(paidLineOf), ...giftNoteLinesOf(row)],
    terms: {
      subtotalCents: row.subtotalCents,
      discountCents: row.discountCents,
      voucherDiscountCents: row.voucherDiscountCents,
      deliveryFeeCents: row.deliveryFeeCents,
      deliveryVatMode: row.deliveryVatMode,
      lateFeeCents: row.lateFeeCents,
      lateFeeAdjustment: row.lateFeeAdjustment,
      vatShares: row.vatShares,
      vatCents: row.vatCents,
      totalCents: row.totalCents,
      ttcTerms: ttcTermsOf(row),
    },
  };
}

type OrderedLineRow = DeliveryNoteOrderRow["lines"][number];

function paidLineOf({
  productNameSnapshot,
  vatRate,
  options,
  giftOfferId,
  ...line
}: OrderedLineRow): DeliveryNoteOrderLine {
  return {
    ...line,
    optionChoices: optionChoicesOf(options),
    productName: productNameSnapshot,
    vatRate: vatRate.toNumber(),
    saleUnit: orderLineSaleUnitOf(line.sku, line.saleUnit),
    gift: giftOfferId !== null,
  };
}

/**
 * Le cadeau rangé à part, en ligne de bon : à 0 €, taxe comprise aussi quand la
 * commande est celle d'un particulier. Jamais fondu dans la ligne payée du même
 * article : c'est ce qui empêche de le facturer.
 */
function giftNoteLinesOf(row: DeliveryNoteOrderRow): readonly DeliveryNoteOrderLine[] {
  const { gift } = row;
  if (gift === null) {
    return [];
  }
  const sealed = isSealed(row) ? 0 : null;
  return [
    {
      sku: gift.sku,
      productName: gift.productNameSnapshot,
      vatRate: gift.vatRate.toNumber(),
      quantity: gift.quantity,
      saleUnit: "piece",
      unitPriceMillicents: 0,
      lineTotalCents: 0,
      unitPriceTtcCents: sealed,
      lineTotalTtcCents: sealed,
      pickupDiscountEligible: true,
      optionChoices: [],
      gift: true,
    },
  ];
}

/** Les lignes de cette commande portent-elles un TTC ? Sans ligne payée, sa méthode le dit. */
function isSealed(row: DeliveryNoteOrderRow): boolean {
  return row.lines.length === 0
    ? vatMethodOf(row.id, row.vatMethod) === "exact_ht"
    : row.lines.every((line) => line.unitPriceTtcCents !== null);
}

/**
 * Les TTC figés d'une commande `exact_ht`, ou `null`. Le CHECK
 * `orders_ttc_terms_iff_exact_ht` les garantit non nuls ensemble.
 *
 * @throws {UnknownOrderVatMethodError}
 * @throws {FrozenAdjustmentUnreadableError} un TTC nul sur une commande `exact_ht`.
 */
function ttcTermsOf(row: DeliveryNoteOrderRow): DeliveryNoteOrderTtcTerms | null {
  if (vatMethodOf(row.id, row.vatMethod) === "line_ht") {
    return null;
  }
  const { discountTtcCents, voucherTtcCents, deliveryFeeTtcCents } = row;
  if (discountTtcCents === null || voucherTtcCents === null || deliveryFeeTtcCents === null) {
    throw new FrozenAdjustmentUnreadableError(row.id, "montants taxe comprise");
  }
  return {
    discountCents: discountTtcCents,
    voucherCents: voucherTtcCents,
    deliveryFeeCents: deliveryFeeTtcCents,
    byRate: ttcByRateOf(row.id, row.ttcByRate),
  };
}
