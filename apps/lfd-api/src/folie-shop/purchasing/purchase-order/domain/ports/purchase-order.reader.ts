import type { PurchaseOrderStatus } from "../entities/purchase-order.js";

/** Une commande dans la liste : sans ses lignes, et sans aucun prix. */
export interface PurchaseOrderSummary {
  readonly id: string;
  readonly reference: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly supplierReference: string | null;
  readonly currencyCode: string;
  readonly destinationLocationId: string;
  readonly estimatedArrivalOn: string;
  readonly status: PurchaseOrderStatus;
  readonly draftedAt: Date;
  readonly placedAt: Date | null;
  /** La saison qu'elle sert ; `null` : aucune. */
  readonly seasonId: string | null;
  readonly seasonCode: string | null;
  readonly pieces: number;
}

/** Une ligne lue par les achats : son contenu, et seulement SI un prix est posé. */
export interface PurchaseOrderLineView {
  readonly id: string;
  readonly position: number;
  readonly packId: string | null;
  readonly packCount: number | null;
  readonly priced: boolean;
  readonly items: readonly {
    readonly id: string;
    readonly sku: string;
    readonly pieces: number;
    /**
     * En conteneur, quel que soit son avancement, annulés et perdus exceptés ;
     * plus ce qui est arrivé sans être annoncé et rattaché à cette commande.
     */
    readonly shipped: number;
    /** Arrivées à l'entrepôt, toutes réceptions confondues, abîmées comprises. */
    readonly received: number;
  }[];
}

export interface PurchaseOrderView extends PurchaseOrderSummary {
  readonly lines: readonly PurchaseOrderLineView[];
}

/**
 * Le port de **lecture** des commandes pour les achats (`folie_shop_purchasing`),
 * distinct du dépôt (ISP) et de la lecture des prix : une personne des
 * achats voit ce qui est commandé, pas ce que ça coûte (`plan-stock.md`, § 2).
 */
export abstract class PurchaseOrderReader {
  /** Les commandes d'un statut, la plus récente d'abord. */
  abstract list(status: PurchaseOrderStatus): Promise<readonly PurchaseOrderSummary[]>;

  abstract one(id: string): Promise<PurchaseOrderView | null>;
}
