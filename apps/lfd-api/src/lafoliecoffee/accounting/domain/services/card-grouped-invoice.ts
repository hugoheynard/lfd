import type { InvoiceVatBreakdown } from "@lfd/money";

/**
 * **La facture regroupée d'un pro qui paie par carte**, sa partie pure
 * (`plan-facture-carte-regroupee.md`, § 3.4, § 8.4, § 8.7). Ni horloge, ni
 * port : les commandes et leurs ventilations sont données.
 */

/** L'arrondi d'une facture regroupée, ou l'écart qui n'en est plus un. */
export type GroupedRounding =
  | { readonly kind: "within"; readonly roundingCents: number }
  | { readonly kind: "beyond"; readonly roundingCents: number; readonly boundCents: number };

/**
 * **L'arrondi (BT-114) de la facture regroupée** (§ 8.12, décidé par Hugo le
 * 2026-12-18) : `encaissé − TTC`. La facture calcule sa TVA une fois, sur la
 * somme des bases (EN 16931) ; chaque commande a été payée avec sa TVA
 * arrondie à part. Les deux diffèrent d'au plus un demi-centime par commande
 * et par taux, d'où la borne : **un centime par commande et par taux de TVA
 * distinct**. Au-delà, l'écart n'est plus un arrondi mais une erreur, et la
 * facture est signalée — jamais émise.
 *
 * `orders` : la ventilation de chaque commande prise seule, ce que sa carte a
 * payé.
 */
export function groupedRounding(
  grouped: InvoiceVatBreakdown,
  orders: readonly InvoiceVatBreakdown[],
): GroupedRounding {
  const paid = orders.reduce((sum, order) => sum + order.totalCents, 0);
  const roundingCents = paid - grouped.totalCents;
  const rates = new Set(
    [...grouped.categories, ...orders.flatMap((order) => order.categories)]
      .filter((category) => category.taxableBaseCents !== 0 || category.vatCents !== 0)
      .map((category) => category.rate),
  );
  const boundCents = orders.length * rates.size;
  return Math.abs(roundingCents) <= boundCents
    ? { kind: "within", roundingCents }
    : { kind: "beyond", roundingCents, boundCents };
}

/**
 * **Le jour de paiement d'une facture regroupée** (§ 8.4) : le DERNIER des
 * jours de paiement de ses commandes, jamais après l'émission
 * (`invoice_paid_before_issue`). `AAAA-MM-JJ` se compare en texte.
 */
export function groupedPaidOn(paidDays: readonly string[], issuedOn: string): string {
  const latest = [...paidDays].sort().at(-1) ?? issuedOn;
  return latest > issuedOn ? issuedOn : latest;
}
