import { lineTotalCents, saleQuantity } from "@lfd/money";

import type { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import type { FrozenInvoiceLine, FrozenInvoiceOrder } from "../invoice-dossier.types.js";
import { invoiceFromDossier } from "../invoice-from-dossier.js";
import { gesturePriceDiscountOf } from "../invoice-gesture-discount.js";
import { guarded } from "./guarded-fixtures.js";
import { realisticInput } from "./facturx-sample-input.js";
import { frozenBon } from "./per-order-cycle-fixtures.js";

/**
 * **Une facture du mois qui porte un geste commercial**
 * (`plan-geste-commercial.md`, § 5) : 34 croissants « Printemps » (0,93 €
 * − 12 %) sur le bon d'origine, puis un complément `gesture` qui en refacture
 * 6 à −50 % et offre 2 pains. BT-148 reste le prix d'avant la promotion,
 * BT-147 l'écart total, BT-146 le net ; un net à zéro pour l'offert. Les
 * dates ne sont comparées qu'entre elles.
 */

export const GESTURE_ORIGIN = "CMD-G1";
export const GESTURE_SUPPLEMENT = "CMD-G2";

const BEFORE_PROMOTION = 93_000;
const AFTER_PROMOTION = 81_840;
const HALF_OF_IT = 40_920;
const BREAD = 250_000;
const PROMOTION = { grossUnitPriceMillicents: BEFORE_PROMOTION, labels: ["Printemps"] };

function line(
  sku: string,
  unitPriceMillicents: number,
  quantity: number,
  rest: Pick<FrozenInvoiceLine, "priceDiscount"> = {},
): FrozenInvoiceLine {
  return {
    sku,
    productNameSnapshot: sku === "CROI" ? "Croissant" : "Pain",
    unitPriceMillicents,
    vatRate: "5.50",
    quantity,
    saleUnit: "piece",
    lineTotalCents: lineTotalCents(unitPriceMillicents, saleQuantity(quantity, "piece")),
    ...rest,
  };
}

/** Le bon d'origine et son complément de geste. */
export function gestureOrders(): readonly FrozenInvoiceOrder[] {
  const origin = {
    ...frozenBon({
      reference: GESTURE_ORIGIN,
      lines: [
        line("CROI", AFTER_PROMOTION, 34, { priceDiscount: PROMOTION }),
        line("PAIN", BREAD, 3),
      ],
    }),
    createdAt: new Date(1_000),
  };
  const half = gesturePriceDiscountOf(PROMOTION, {
    mode: "percent",
    value: 5_000,
    chainUnitMillicents: AFTER_PROMOTION,
    reasonCode: "damaged_goods",
  });
  const offered = gesturePriceDiscountOf(null, {
    mode: "offered",
    chainUnitMillicents: BREAD,
    reasonCode: "goodwill",
  });
  const supplement = {
    ...frozenBon({
      reference: GESTURE_SUPPLEMENT,
      lines: [
        line("CROI", HALF_OF_IT, 6, { priceDiscount: half }),
        line("PAIN", 0, 2, { priceDiscount: offered }),
      ],
    }),
    createdAt: new Date(2_000),
    gestureOn: { originReference: GESTURE_ORIGIN },
  };
  return [origin, supplement];
}

/** La facture émise par le chemin réel : dossier, puis pièce. */
export function gestureInvoice(): Invoice {
  const computed = simulateInvoiceDossier(gestureOrders()).invoice;
  const {
    lines: _lines,
    vat: _vat,
    ...issue
  } = realisticInput({ id: "inv_gesture", vat: computed.vat });
  return invoiceFromDossier({ ...issue, orders: guarded(issue.orders), computed });
}
