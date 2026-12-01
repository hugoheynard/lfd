import type { FrozenInvoiceOrder, InconsistentOrder } from "./invoice-dossier.types.js";
import { splitInvoiceOrder } from "./invoice-order-split.js";

/**
 * **Un bon dont le total ne se recompose pas** à partir de ses propres montants
 * figés : `Σ lignes − remise − bon de fidélité + port + surtaxe + TVA`.
 *
 * Les remises sont celles que la facture déduit, **bornées** comme le bon
 * les a bornées (`invoice-order-split.ts`, 2026-10-22) : une remise figée
 * au-delà du panier — bons d'avant `90eac6979` — n'est plus déduite en entier
 * par la facture, et n'est donc plus un écart. La règle ne suppose aucun cas :
 * tout bon qui ne vérifie pas l'égalité est signalé (décision de Hugo,
 * 2026-10-08). Les trois écarts du plan (§3.4) supposent cette égalité
 * bon par bon ; sans elle, ils ne s'additionnent plus en la différence. L'écart
 * de ces bons devient donc un **quatrième terme nommé**, et la somme reste
 * exacte au centime.
 *
 * `gapCents` = total recomposé − total figé : ce que la facture, qui recompose,
 * compte de plus que le bon pour ce même bon.
 */
export function inconsistentOrders(
  orders: readonly FrozenInvoiceOrder[],
): readonly InconsistentOrder[] {
  return orders
    .map((order) => ({ order, recomposed: recomposedTotalCents(order) }))
    .filter(({ order, recomposed }) => recomposed !== order.totalCents)
    .map(({ order, recomposed }) => ({
      reference: order.reference,
      recomposedTotalCents: recomposed,
      totalCents: order.totalCents,
      gapCents: recomposed - order.totalCents,
    }));
}

function recomposedTotalCents(order: FrozenInvoiceOrder): number {
  return orderPretaxCents(order) + order.vatCents;
}

/**
 * **Le HT d'un bon tel que la facture le compte** : `Σ lignes − remise −
 * bon de fidélité + port + surtaxe`, les remises bornées comme le bon les a
 * bornées (`splitInvoiceOrder`).
 *
 * C'est la part de ce bon dans la base imposable de sa facture : les lignes,
 * les remises, le bon de fidélité, le port et la surtaxe se découpent tous
 * bon par bon (`invoice-dossier.ts`), et rien n'existe au niveau de la
 * facture seule (vérifié le 2026-12-01). La somme des HT des bons d'une facture vaut donc sa base
 * imposable au centime — `Invoice.issue` le vérifie —, et c'est ce chiffre
 * que la page de correspondance des bons imprime en face de chacun.
 *
 * Une seule arithmétique : le total recomposé d'un bon (ci-dessus) en est la
 * somme avec sa TVA figée. Homonyme de `orderPretaxCents` de `@lfd/money`,
 * le « Total HT » imprimé sur le bon, qui arrête les articles remisés à zéro
 * sans borner la remise sur ses seules lignes éligibles : les deux coïncident
 * sur un bon cohérent, et c'est celle-ci que la facture compte.
 */
export function orderPretaxCents(order: FrozenInvoiceOrder): number {
  const goods = order.lines.reduce((total, line) => total + line.lineTotalCents, 0);
  const split = splitInvoiceOrder(order);
  return (
    goods -
    split.pickupDiscountCents -
    split.voucherCents +
    order.deliveryFeeCents +
    order.lateFeeCents
  );
}
