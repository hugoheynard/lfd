import type { OrderQuoteCutoffView } from '@lfd/contracts';
import type { AdminOrderEstimateNotice } from '@lfd/backoffice-contracts';

/** Le refus « trop tard pour ce jour » — il ne dit pas si c'est la journée ou un produit. */
const CUTOFF_PAST = 'orders.cutoff.past';

/**
 * **Le refus d'un devis, en nommant le produit qui ferme.** « Il est trop tard
 * pour être servi à cette date » fait chercher une autre date alors qu'un seul
 * article, avec sa propre limite, retient tout le panier. Quand la journée est
 * fermée pour toutes les lignes, ou sans avis, le message du serveur reste.
 */
export function particularRefusalText(
  refusal: AdminOrderEstimateNotice,
  cutoff: OrderQuoteCutoffView | null,
  lines: readonly { readonly sku: string; readonly name: string }[],
): string {
  const closed = new Set((cutoff?.closedByItemLimit ?? []).map((line) => line.sku));
  const names = lines.filter((line) => closed.has(line.sku)).map((line) => line.name);
  if (refusal.code !== CUTOFF_PAST || names.length === 0 || names.length === lines.length) {
    return refusal.message;
  }
  return names.length === 1
    ? `« ${names.join('')} » ne se commande plus pour ce jour : retirez-le, choisissez une autre date, ou demandez à une personne qui peut passer outre sa limite.`
    : `Ces produits ne se commandent plus pour ce jour : ${names.join(', ')}. Retirez-les, choisissez une autre date, ou demandez à une personne qui peut passer outre leur limite.`;
}
