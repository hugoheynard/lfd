import type { OrderSheetDetails } from "../../../../channels/commerce/day-orders.reader.js";
import type { ProductionLineSnapshot, ProductionOrderSnapshot } from "../../../../day/index.js";

/** Le bon figé d'un particulier en retrait, sans adresse ni contact convenu. */
export function publicDetails(
  name: string,
  window: OrderSheetDetails["window"],
  extra: Partial<OrderSheetDetails> = {},
): OrderSheetDetails {
  return {
    tradeName: "",
    legalName: name,
    pickupLabel: null,
    address: null,
    window,
    contact: null,
    signatureRequired: false,
    note: "",
    recurring: false,
    externalOrderNumber: null,
    crate: null,
    customerPhone: "06 12 34 56 78",
    settlement: { kind: "to_collect", label: "À régler" },
    addressNote: "",
    procedure: [],
    ...extra,
  };
}

export function croissants(quantity: number): ProductionLineSnapshot {
  return { sku: "VIE-001", productName: "Croissant", quantity, saleUnit: "piece" };
}

/** Une commande de particulier en retrait à `destination`. */
export function publicPickup(
  reference: string,
  destination: string,
  details: OrderSheetDetails | null,
  lines: readonly ProductionLineSnapshot[] = [croissants(2)],
): ProductionOrderSnapshot {
  return {
    packed: null,
    orderId: `id-${reference}`,
    rank: 1,
    reference,
    customerLabel: details?.legalName ?? `Client ${reference}`,
    fulfillmentMethod: "pickup",
    destination,
    dueAt: details?.window?.start ?? details?.window?.end ?? null,
    clientele: "public",
    siteId: `site-${destination}`,
    offPlan: false,
    sheetDetails: details,
    lines,
  };
}
