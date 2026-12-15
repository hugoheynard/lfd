import type { ShipmentStatus } from "../entities/shipment.js";

/** Un conteneur dans la liste, sans ses lignes. */
export interface ShipmentRecord {
  readonly id: string;
  readonly reference: string;
  readonly carrier: string | null;
  readonly destinationLocationId: string;
  readonly status: ShipmentStatus;
  readonly departedOn: string | null;
  readonly expectedArrivalOn: string | null;
  readonly arrivedOn: string | null;
  readonly pieces: number;
}

export interface ShipmentLineView {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly pieces: number;
}

/** Un carton annoncé par la liste de colisage en vigueur d'un fournisseur. */
export interface AnnouncedCartonView {
  readonly number: string;
  readonly lines: readonly { readonly sku: string; readonly pieces: number }[];
}

export interface PackingListView {
  readonly id: string;
  readonly supplierId: string;
  readonly fileName: string;
  readonly importedAt: Date;
  readonly cartons: readonly AnnouncedCartonView[];
}

export interface ShipmentDetail extends ShipmentRecord {
  readonly lines: readonly ShipmentLineView[];
  readonly packingLists: readonly PackingListView[];
}

/** Ce que les achats lisent : le retard, déduit au `Clock`, en plus. */
export type ShipmentSummary = ShipmentRecord & { readonly late: boolean };
export type ShipmentView = ShipmentDetail & { readonly late: boolean };

/**
 * Le port de **lecture** des conteneurs pour les achats
 * (`folie_shop_purchasing`), distinct du dépôt (ISP). Aucun frais n'en sort :
 * ils ont leur lecture, sous le droit de la valeur.
 */
export abstract class ShipmentReader {
  /** Les conteneurs de ces états, la prochaine arrivée prévue d'abord. */
  abstract list(statuses: readonly ShipmentStatus[]): Promise<readonly ShipmentRecord[]>;

  abstract one(id: string): Promise<ShipmentDetail | null>;
}
