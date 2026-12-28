import type { EventSupplierKind } from "../../../supplier/domain/entities/event-supplier.js";
import type { PurchaseOrderState } from "../entities/purchase-order.js";

/** Un bon, et ce que son papier dit des autres versions. */
export interface PurchaseOrderWithHistory {
  readonly order: PurchaseOrderState;
  /** La version juste avant ; `null` pour la première. */
  readonly previous: PurchaseOrderState | null;
  /** La plus récente de toutes. */
  readonly latestVersion: number;
  /** Elle ne change jamais : elle se lit sur le fournisseur, pas dans le bon. */
  readonly supplierKind: EventSupplierKind;
}

/** Port de **lecture** d'un bon, pour son papier. */
export abstract class PurchaseOrderReader {
  /** `null` : inconnu, ou d'un autre événement. */
  abstract find(eventId: string, purchaseOrderId: string): Promise<PurchaseOrderWithHistory | null>;
}
