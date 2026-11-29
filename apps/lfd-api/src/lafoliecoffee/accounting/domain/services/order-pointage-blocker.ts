import type { InvoiceIssuanceBlocker, InvoiceOrderFacts } from "./invoice-issuance-blockers.js";

/** Le refus d'une facture faute de pointage cite au plus ces bons, et compte le reste. */
export const UNPOINTED_NAMED_MAX = 10;

/**
 * **Une facture dont un bon n'est pas pointé ne part pas** (Hugo, 2026-11-29 :
 * le pointage bloque la facture ; `plan-pointage-avant-facture.md`, § 16 et
 * § 28). UN manque pour toute la facture, pas une phrase par bon : il nomme
 * les {@link UNPOINTED_NAMED_MAX} premiers et compte le reste, puis dit la
 * sortie. La facture du payeur reste retenue jusque-là ; ses livraisons
 * partiraient sur la facture suivante si rien n'est fait avant elle.
 */
export function orderPointageBlockers(
  orders: readonly InvoiceOrderFacts[],
): readonly InvoiceIssuanceBlocker[] {
  const unpointed = orders.filter((order) => order.notPointed === true);
  if (unpointed.length === 0) {
    return [];
  }
  const named = unpointed.slice(0, UNPOINTED_NAMED_MAX).map((order) => order.reference);
  const rest = unpointed.length - named.length;
  const list = rest > 0 ? `${named.join(", ")} et ${String(rest)} autre(s)` : named.join(", ");
  return [
    {
      code: "order_not_pointed",
      message:
        `${String(unpointed.length)} bon(s) ne sont pas pointés : ${list}. La facture de ce ` +
        "client est retenue : pointez-les dans Comptabilité › Rattrapages, onglet « Clôtures », " +
        "puis émettez la facture de cette clôture.",
    },
  ];
}
