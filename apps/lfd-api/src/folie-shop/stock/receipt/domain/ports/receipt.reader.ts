import type { ReceiptSnapshot, ReceiptStatus } from "../entities/receipt-state.js";

/** Une réception dans la liste. */
export interface ReceiptSummary {
  readonly id: string;
  readonly shipmentId: string;
  readonly shipmentReference: string;
  readonly warehouseId: string;
  readonly status: ReceiptStatus;
  readonly openedAt: Date;
  readonly validatedAt: Date | null;
}

/** Le port de **lecture** des réceptions, distinct du dépôt (ISP) : il ne verrouille rien. */
export abstract class ReceiptReader {
  /** Les réceptions d'un état, la plus récente d'abord. */
  abstract list(status: ReceiptStatus): Promise<readonly ReceiptSummary[]>;

  /** L'état écrit ; le compté par ligne s'en déduit. */
  abstract one(id: string): Promise<ReceiptSnapshot | null>;

  /** Ceux de ces conteneurs qui ont déjà leur réception. */
  abstract openedFor(shipmentIds: readonly string[]): Promise<ReadonlySet<string>>;
}
