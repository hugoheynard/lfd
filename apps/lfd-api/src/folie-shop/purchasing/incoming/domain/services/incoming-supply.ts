import type { IncomingSupply } from "../../../channels/incoming-supply.reader.js";

/** Un article d'une commande passée : ce qu'il en reste à mettre en conteneur. */
export interface OrderedPieces {
  readonly sku: string;
  readonly order: {
    readonly id: string;
    readonly reference: string;
    readonly warehouseId: string;
    readonly estimatedArrivalOn: string;
  };
  readonly ordered: number;
  /**
   * Déjà en conteneur, réceptionnés compris, et reçues sans avoir été
   * annoncées ; annulés et perdus exceptés.
   */
  readonly shipped: number;
}

/** Une ligne d'un conteneur pas encore réceptionné. */
export interface ShippedPieces {
  readonly sku: string;
  readonly pieces: number;
  readonly shipment: {
    readonly id: string;
    readonly reference: string;
    readonly warehouseId: string;
    readonly expectedArrivalOn: string | null;
    readonly arrivedOn: string | null;
  };
  /** L'arrivée que sa commande estime : la date d'un conteneur qui n'a pas la sienne. */
  readonly orderEstimatedArrivalOn: string;
}

/**
 * **L'à venir** (`plan-stock.md`, § 5.5) : une entrée par SKU et par source.
 * Un conteneur part vers SON entrepôt, qui n'est pas toujours celui de la
 * commande. Deux commandes du même SKU dans un conteneur s'additionnent, et
 * sans date de conteneur la plus tardive de leurs estimations vaut.
 */
export function incomingSupplies(
  ordered: readonly OrderedPieces[],
  shipped: readonly ShippedPieces[],
): readonly IncomingSupply[] {
  const bySource = new Map<string, IncomingSupply>();
  for (const supply of [...ordered.map(fromOrder), ...shipped.map(fromShipment)]) {
    const key = `${supply.source.kind}:${supply.source.id}:${supply.sku}`;
    const before = bySource.get(key);
    bySource.set(key, before === undefined ? supply : merged(before, supply));
  }
  return [...bySource.values()]
    .filter((supply) => supply.pieces > 0)
    .sort(
      (a, b) =>
        a.expectedOn.localeCompare(b.expectedOn) ||
        a.sku.localeCompare(b.sku) ||
        a.source.reference.localeCompare(b.source.reference),
    );
}

function fromOrder({ sku, order, ordered, shipped }: OrderedPieces): IncomingSupply {
  return {
    sku,
    warehouseId: order.warehouseId,
    pieces: Math.max(0, ordered - shipped),
    expectedOn: order.estimatedArrivalOn,
    source: { kind: "order", id: order.id, reference: order.reference },
  };
}

function fromShipment(line: ShippedPieces): IncomingSupply {
  const { shipment } = line;
  return {
    sku: line.sku,
    warehouseId: shipment.warehouseId,
    pieces: line.pieces,
    expectedOn: shipment.arrivedOn ?? shipment.expectedArrivalOn ?? line.orderEstimatedArrivalOn,
    source: { kind: "shipment", id: shipment.id, reference: shipment.reference },
  };
}

function merged(before: IncomingSupply, next: IncomingSupply): IncomingSupply {
  return {
    ...before,
    pieces: before.pieces + next.pieces,
    expectedOn: before.expectedOn > next.expectedOn ? before.expectedOn : next.expectedOn,
  };
}
