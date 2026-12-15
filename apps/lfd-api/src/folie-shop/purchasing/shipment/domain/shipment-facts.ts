import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits du conteneur, sous le sujet `folie_shop_shipment`
 * (`plan-stock.md`, § 11). Des valeurs écrites : elles gardent leur nom.
 * Aucun ne porte de montant.
 */
export const SHIPMENT_FACTS = {
  planned: "folie_shop_shipment.planned",
  detailsChanged: "folie_shop_shipment.details_changed",
  lineSet: "folie_shop_shipment.line_set",
  lineRemoved: "folie_shop_shipment.line_removed",
  packingListImported: "folie_shop_shipment.packing_list_imported",
  destinationChanged: "folie_shop_shipment.destination_changed",
  departed: "folie_shop_shipment.departed",
  etaChanged: "folie_shop_shipment.eta_changed",
  arrived: "folie_shop_shipment.arrived",
  received: "folie_shop_shipment.received",
  cancelled: "folie_shop_shipment.cancelled",
  lost: "folie_shop_shipment.lost",
  costAdded: "folie_shop_shipment.cost_added",
  lateCostAdded: "folie_shop_shipment.late_cost_added",
  lateCostReversed: "folie_shop_shipment.late_cost_reversed",
  costWithdrawn: "folie_shop_shipment.cost_withdrawn",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SHIPMENT_SUBJECT = "folie_shop_shipment";
