import type { AnnouncedShipment, HeldPurchase } from "../../../../channels/purchasing/index.js";
import { ExchangeRate } from "../../value-objects/exchange-rate.js";
import type { ScanTarget } from "../receipt-scan.js";
import { Receipt } from "../receipt.js";

export const AT = new Date(0);
/** Un jour comparé à lui-même seulement. */
export const RATE_DAY = "2000-03-01";

export function announcedItem(orderItemId: string, sku: string, pieces: number, order = "PO-1") {
  return {
    orderItemId,
    orderReference: order,
    supplierName: "Atelier Ningbo",
    currencyCode: "USD",
    sku,
    pieces,
  };
}

/** Un conteneur arrivé : dix mugs pour une commande, cinq pour la suivante, huit casquettes. */
export function announced(overrides: Partial<AnnouncedShipment> = {}): AnnouncedShipment {
  return {
    id: "sh-1",
    reference: "MSKU-1",
    warehouseId: "w",
    awaitsReceipt: true,
    stateLabel: "arrivé",
    lines: [
      announcedItem("it-1", "MUG", 10),
      announcedItem("it-2", "MUG", 5, "PO-2"),
      announcedItem("it-3", "CAP", 8, "PO-2"),
    ],
    ...overrides,
  };
}

export function openedReceipt(shipment: AnnouncedShipment = announced()): Receipt {
  let next = 0;
  return Receipt.open({
    id: "rc-1",
    shipment,
    binId: "w-gen",
    openedAt: AT,
    nextId: () => `line-${String((next += 1))}`,
  });
}

export function usdRate(perEuro = "1.25"): ExchangeRate {
  return ExchangeRate.of({
    currencyCode: "USD",
    perEuro,
    ratedOn: RATE_DAY,
    source: "BNP",
    today: RATE_DAY,
  });
}

/** Chaque article à `unitPriceMinor` cents de dollar. */
export function purchase(
  prices: Readonly<Record<string, number>>,
  costs: HeldPurchase["costs"] = [],
): HeldPurchase {
  return {
    prices: new Map(
      Object.entries(prices).map(([id, unitPriceMinor]) => [
        id,
        { unitPriceMinor, currencyCode: "USD", currencyExponent: 2 },
      ]),
    ),
    costs,
  };
}

export function piece(sku: string): ScanTarget {
  return { kind: "item", id: sku, contents: [{ sku, pieces: 1, orderItemId: null }] };
}

export function carton(id: string, orderItemId: string, sku: string, pieces: number): ScanTarget {
  return { kind: "carton", id, contents: [{ sku, pieces, orderItemId }] };
}
