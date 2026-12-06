import type { PointageGapCode } from "@lfd/backoffice-contracts";

import type { InHouseOrder } from "../ports/in-house-orders.reader.js";
import type { InHouseMonth } from "../value-objects/in-house-month.js";
import { POINTAGE_GAP_LABELS } from "./pointage-gaps.js";

/**
 * **Les écarts d'une commande interne** (voir
 * `commandes-a-zero-et-offertes.md`, § 8) — ceux de l'acheminement
 * seulement, aucun d'argent : pas encore remise (`delivery_unknown`), un
 * arrêt resté ouvert (`open_stop`), un rattrapage proposé qui attend sa
 * validation (`proposal_pending`). Une commande qui en porte un ne se pointe
 * pas.
 */
export function inHouseGapsOf(
  order: InHouseOrder,
  openStop: boolean,
  proposalPending: boolean,
): readonly PointageGapCode[] {
  const gaps: PointageGapCode[] = [];
  if (order.receivedOn === null) {
    gaps.push("delivery_unknown");
  }
  if (openStop) {
    gaps.push("open_stop");
  }
  if (proposalPending) {
    gaps.push("proposal_pending");
  }
  return gaps;
}

/** Ce que le refus d'un lot de restaurant juge. */
export interface InHouseBatchFacts {
  readonly batch: readonly string[];
  /** Les commandes internes servies dans le mois (`InHouseOrdersReader`). */
  readonly served: readonly InHouseOrder[];
  readonly restaurantId: string;
  readonly month: InHouseMonth;
  readonly openStops: ReadonlySet<string>;
  readonly pending: ReadonlySet<string>;
}

/**
 * **Pourquoi des commandes du lot ne se pointent pas**, une phrase par
 * commande fautive (vide : le lot passe) : pas une interne servie dans ce
 * mois, d'un autre restaurant, ou porteuse d'un écart. Le lot est refusé EN
 * ENTIER dès qu'il y en a une — rien n'est pointé à moitié.
 *
 * Pur.
 */
export function inHousePointageFaults(facts: InHouseBatchFacts): readonly string[] {
  const served = new Map(facts.served.map((order) => [order.orderId, order]));
  return facts.batch.flatMap((orderId) => {
    const order = served.get(orderId);
    if (order === undefined || !facts.month.contains(order.servedOn)) {
      return [
        `la commande ${orderId} n'est pas une commande interne servie en ${facts.month.key} (annulée, d'un autre mois, ou pas interne)`,
      ];
    }
    if (order.restaurantCompanyId !== facts.restaurantId) {
      return [`${order.orderNumber} (commande d'un autre restaurant)`];
    }
    const gaps = inHouseGapsOf(order, facts.openStops.has(orderId), facts.pending.has(orderId));
    return gaps.length === 0
      ? []
      : [`${order.orderNumber} (${gaps.map((gap) => POINTAGE_GAP_LABELS[gap]).join(", ")})`];
  });
}
