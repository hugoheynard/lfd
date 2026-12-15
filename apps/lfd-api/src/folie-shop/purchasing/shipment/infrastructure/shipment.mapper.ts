import type {
  FolieShopShipment as ShipmentRow,
  FolieShopShipmentLine as LineRow,
} from "../../../../platform/database/client/client.js";
import { dateColumnOf, dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { ShipmentSnapshot } from "../domain/entities/shipment.js";

export type ShipmentWithLines = ShipmentRow & { readonly lines: readonly LineRow[] };

/** Ligne → instantané du conteneur, lignes par article de commande. */
export function toSnapshot(row: ShipmentWithLines): ShipmentSnapshot {
  return {
    id: row.id,
    reference: row.reference,
    carrier: row.carrier,
    destinationLocationId: row.destinationLocationId,
    status: row.status,
    departedOn: optionalDay(row.departedOn),
    expectedArrivalOn: optionalDay(row.expectedArrivalOn),
    arrivedOn: optionalDay(row.arrivedOn),
    plannedAt: row.plannedAt,
    lines: [...row.lines]
      .sort((a, b) => a.orderItemId.localeCompare(b.orderItemId))
      .map(({ orderItemId, pieces }) => ({ orderItemId, pieces })),
  };
}

/** L'instantané → les colonnes du conteneur, sans ses lignes. */
export function shipmentColumns(snapshot: ShipmentSnapshot): ShipmentRow {
  return {
    id: snapshot.id,
    reference: snapshot.reference,
    carrier: snapshot.carrier,
    destinationLocationId: snapshot.destinationLocationId,
    status: snapshot.status,
    departedOn: optionalColumn(snapshot.departedOn),
    expectedArrivalOn: optionalColumn(snapshot.expectedArrivalOn),
    arrivedOn: optionalColumn(snapshot.arrivedOn),
    plannedAt: snapshot.plannedAt,
  };
}

export function optionalDay(value: Date | null): string | null {
  return value === null ? null : dayOf(value);
}

function optionalColumn(day: string | null): Date | null {
  return day === null ? null : dateColumnOf(day);
}
