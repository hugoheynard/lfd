import { BUSINESS_TIME_ZONE } from "@lfd/contracts";

import type { InvoiceIssuanceBlocker, InvoiceOrderFacts } from "./invoice-issuance-blockers.js";

/** Le refus cite au plus ces bons, et compte le reste. */
const NAMED_MAX = 10;

const DAY = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: BUSINESS_TIME_ZONE,
});

/**
 * **Une facture dont un bon attend la validation d'un rattrapage d'argent ne
 * part pas** (`plan-pointage-avant-facture.md`, §§ 25, 26 et 29) : facturer
 * pendant qu'une annulation est proposée ferait partir un montant que la
 * validation peut défaire. UN manque pour toute la facture : il nomme les
 * bons et le jour de leur proposition, compte le reste, et dit la sortie.
 *
 * La facture carte ne le lit pas : ses bons ne portent jamais la marque.
 */
export function orderProposalBlockers(
  orders: readonly InvoiceOrderFacts[],
): readonly InvoiceIssuanceBlocker[] {
  const held = orders.flatMap((order) =>
    order.adjustmentPendingSince === undefined
      ? []
      : [`${order.reference} (proposé le ${DAY.format(order.adjustmentPendingSince)})`],
  );
  if (held.length === 0) {
    return [];
  }
  const named = held.slice(0, NAMED_MAX);
  const rest = held.length - named.length;
  const list = rest > 0 ? `${named.join(", ")} et ${String(rest)} autre(s)` : named.join(", ");
  return [
    {
      code: "adjustment_pending",
      message:
        `${String(held.length)} bon(s) attendent la validation d'un rattrapage : ${list}. La ` +
        "facture de ce client est retenue : faites valider, refuser ou retirer la proposition " +
        "dans Comptabilité › Rattrapages, onglet « À valider », puis émettez la facture de " +
        "cette clôture.",
    },
  ];
}
