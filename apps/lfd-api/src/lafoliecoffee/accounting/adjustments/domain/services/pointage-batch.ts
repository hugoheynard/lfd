import { POINTAGE_MAX_ORDERS } from "@lfd/backoffice-contracts";

import type { BillingFollow } from "../../../domain/ports/statement-billing.reader.js";
import { billedPayerOf } from "../../../domain/services/billed-payer.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import { PointageBatchInvalidError } from "../errors/pointage-errors.js";
import { POINTAGE_GAP_LABELS, pointageGapsOf } from "./pointage-gaps.js";

/**
 * **Le lot d'un geste de pointage** : les identifiants sans doublon, au moins
 * un, au plus {@link POINTAGE_MAX_ORDERS} — une transaction et un verrou par
 * geste (`le-pointage-et-les-rattrapages.md`, mineurs).
 *
 * @throws {PointageBatchInvalidError} vide, ou trop large.
 */
export function pointageBatchOf(orderIds: readonly string[]): readonly string[] {
  const batch = [...new Set(orderIds)];
  if (batch.length === 0) {
    throw new PointageBatchInvalidError("Aucun bon à pointer : cochez au moins un bon.");
  }
  if (batch.length > POINTAGE_MAX_ORDERS) {
    throw new PointageBatchInvalidError(
      `Un pointage prend au plus ${String(POINTAGE_MAX_ORDERS)} bons à la fois : ` +
        `${String(batch.length)} sont cochés. Pointez-les en plusieurs fois.`,
    );
  }
  return batch;
}

/** Ce que le refus d'un lot juge. */
export interface PointageBatchFacts {
  readonly batch: readonly string[];
  /** Ceux du lot que la facture prendrait (`PointableOrdersReader`). */
  readonly found: readonly InvoiceableOrder[];
  readonly follows: readonly BillingFollow[];
  readonly payerId: string;
  readonly openStops: ReadonlySet<string>;
}

/**
 * **Pourquoi des bons du lot ne se pointent pas**, une phrase par bon fautif
 * (vide : le lot passe) : absent de toute facture à venir, d'un autre payeur,
 * ou porteur d'un écart de v1. Le lot est refusé EN ENTIER dès qu'il y en a
 * un — rien n'est pointé à moitié.
 */
export function pointageFaults(facts: PointageBatchFacts): readonly string[] {
  const found = new Map(facts.found.map((order) => [order.orderId, order]));
  return facts.batch.flatMap((orderId) => {
    const order = found.get(orderId);
    if (order === undefined) {
      return [
        `la commande ${orderId} n'est dans aucune facture à venir (facturée, annulée, ou pas remise)`,
      ];
    }
    if (billedPayerOf(order, facts.follows) !== facts.payerId) {
      return [`${order.orderNumber} (facturé à un autre client)`];
    }
    const gaps = pointageGapsOf(order, facts.openStops.has(orderId));
    return gaps.length === 0
      ? []
      : [`${order.orderNumber} (${gaps.map((gap) => POINTAGE_GAP_LABELS[gap]).join(", ")})`];
  });
}
