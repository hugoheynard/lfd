import type { OrderHandoverAfterTheFact } from "../channels/commerce/order-handover-history.reader.js";

/** Les trois colonnes de la marque, telles que Prisma les rend. */
export interface AfterTheFactColumns {
  readonly recordedAfterTheFactAt: Date | null;
  readonly afterTheFactReason: string | null;
  readonly handedOverTimeKnown: boolean;
}

/**
 * Les colonnes de la marque → la marque, ou `null` pour un retrait gravé à
 * l'instant du geste. La base tient les deux premières ensemble (CHECK
 * `order_handover_after_the_fact_paired`) ; une seule posée ne se relit pas.
 * Partagé par le dépôt qui réhydrate et le lecteur du dossier de facturation.
 */
export function afterTheFactOf(row: AfterTheFactColumns): OrderHandoverAfterTheFact | null {
  if (row.recordedAfterTheFactAt === null || row.afterTheFactReason === null) {
    return null;
  }
  return {
    recordedAt: row.recordedAfterTheFactAt,
    reason: row.afterTheFactReason,
    timeKnown: row.handedOverTimeKnown,
  };
}
