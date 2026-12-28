import type { PurchaseOrderContent } from "../value-objects/purchase-order-content.js";
import type { PurchaseOrderRecipient } from "../value-objects/purchase-order-recipient.js";

/** Le `CHECK purchase_order_status_shape` de la base admet exactement cette liste. */
export const PURCHASE_ORDER_STATUSES = ["issued", "replaced", "cancelled"] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

/** L'état d'une version, tel que la base le garde. */
export interface PurchaseOrderState {
  readonly id: string;
  readonly orderId: string;
  readonly supplierId: string;
  readonly number: string;
  readonly version: number;
  readonly status: PurchaseOrderStatus;
  readonly content: PurchaseOrderContent;
  readonly recipient: PurchaseOrderRecipient;
  readonly issuedBy: string;
  readonly issuedAt: Date;
  /** Remplacée ou annulée : par qui, et quand. */
  readonly closedBy: string | null;
  readonly closedAt: Date | null;
}

/**
 * **Une version d'un bon de commande.** Elle se referme une fois, et rien d'autre
 * n'en change : ce que le fournisseur a reçu reste lisible.
 */
export class PurchaseOrder {
  private constructor(private state: PurchaseOrderState) {}

  static rehydrate(state: PurchaseOrderState): PurchaseOrder {
    return new PurchaseOrder(state);
  }

  get snapshot(): PurchaseOrderState {
    return this.state;
  }

  get isInForce(): boolean {
    return this.state.status === "issued";
  }

  close(status: Exclude<PurchaseOrderStatus, "issued">, by: string, at: Date): void {
    this.state = { ...this.state, status, closedBy: by, closedAt: at };
  }
}
