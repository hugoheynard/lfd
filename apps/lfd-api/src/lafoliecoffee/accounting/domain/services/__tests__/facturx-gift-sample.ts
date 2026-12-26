import type { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import type { FrozenInvoiceLine, FrozenInvoiceOrder } from "../invoice-dossier.types.js";
import { invoiceFromDossier } from "../invoice-from-dossier.js";
import { gesturePriceDiscountOf } from "../invoice-gesture-discount.js";
import { giftInvoiceLineOf } from "../invoice-gift-line.js";
import { realisticInput } from "./facturx-sample-input.js";
import { guarded } from "./guarded-fixtures.js";
import { frozenBon } from "./per-order-cycle-fixtures.js";

/**
 * **Des factures qui portent le cadeau d'une commande**
 * (`documentation/promotions/plan-une-seule-bouteille.md`). Les prix sont inventés ;
 * les dates ne sont comparées qu'entre elles.
 */

/** 6,66667 € HT, l'étiquette à 8,00 € d'un article à 20 %. */
export const CIDER_VALUE = 666_667;
const CIDER_LINE_CENTS = 1_333;

const GALETTE: FrozenInvoiceLine = {
  sku: "GAL",
  productNameSnapshot: "Galette",
  unitPriceMillicents: 2_000_000,
  vatRate: "5.50",
  quantity: 3,
  saleUnit: "piece",
  lineTotalCents: 6_000,
};

/** Deux cidres payés, au prix d'entrée. */
export const PAID_CIDER: FrozenInvoiceLine = {
  sku: "CID",
  productNameSnapshot: "Cidre doux",
  unitPriceMillicents: CIDER_VALUE,
  vatRate: "20.00",
  quantity: 2,
  saleUnit: "piece",
  lineTotalCents: CIDER_LINE_CENTS,
};

/** Des cidres offerts par l'offre cadeau ; sans valeur : une commande d'avant. */
export function giftCider(quantity: number, valueMillicents: number | null): FrozenInvoiceLine {
  return giftInvoiceLineOf({
    sku: "CID",
    productName: "Cidre doux",
    vatRate: "20.00",
    quantity,
    valueMillicents,
  });
}

/** Un cidre payé que l'équipe offre : un geste, pas un cadeau de commande. */
export function gestureCider(orderReference: string): FrozenInvoiceLine {
  return {
    ...PAID_CIDER,
    unitPriceMillicents: 0,
    quantity: 1,
    lineTotalCents: 0,
    priceDiscount: gesturePriceDiscountOf(null, {
      mode: "offered",
      chainUnitMillicents: CIDER_VALUE,
      reasonCode: "goodwill",
    }),
    gestureOn: { originReference: orderReference },
  };
}

/** Un bon : trois galettes, et ces lignes. */
export function giftedBon(
  reference: string,
  lines: readonly FrozenInvoiceLine[],
): FrozenInvoiceOrder {
  return frozenBon({ reference, lines: [GALETTE, ...lines] });
}

/** La facture émise de ces bons, par le chemin réel : dossier, puis pièce. */
export function invoiceOfBons(id: string, orders: readonly FrozenInvoiceOrder[]): Invoice {
  const computed = simulateInvoiceDossier(orders).invoice;
  const { lines: _lines, vat: _vat, ...issue } = realisticInput({ id, vat: computed.vat });
  return invoiceFromDossier({ ...issue, orders: guarded(issue.orders), computed });
}

/** Le seul article à 20 % est offert : la catégorie existe, à base 0. */
export function giftAloneAtItsRate(): Invoice {
  return invoiceOfBons("inv_gift_rate", [giftedBon("ORD-K1", [giftCider(3, CIDER_VALUE)])]);
}

/** Le même cidre payé, offert par un geste, offert en cadeau, et offert sans valeur connue. */
export function giftBesideGesture(): Invoice {
  return invoiceOfBons("inv_gift_gesture", [
    giftedBon("ORD-K1", [PAID_CIDER, gestureCider("ORD-K1"), giftCider(2, CIDER_VALUE)]),
    giftedBon("ORD-K2", [giftCider(3, null)]),
  ]);
}
