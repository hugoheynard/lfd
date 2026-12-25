import type { CommerceOperationView } from '@lfd/backoffice-contracts';

import { formatInstant } from '../../operations/operation-schedule';

/** Ce que la passation refuse à côté d'une opération seule : dit avant le choix. */
export const SIDE_ARTICLE_HINT =
  'Avec une opération, un article vendu à côté, comme le cidre, doit être dans sa sélection pour être commandable.';

/**
 * Pourquoi les particuliers ne voient pas l'opération, en suite de la phrase
 * qui la nomme ; `null` quand elle peut leur être montrée.
 */
function unshowableReason(operation: CommerceOperationView): string | null {
  if (operation.archivedAt !== null) {
    return 'est archivée';
  }
  if (operation.hidden) {
    return 'est masquée';
  }
  if (operation.audience === 'pro') {
    return 'est réservée aux professionnels';
  }
  return operation.state === 'ended' ? 'est terminée' : null;
}

/** Les opérations qu'on peut montrer seules aux particuliers. */
export function publicOperationsOf(
  operations: readonly CommerceOperationView[],
): readonly CommerceOperationView[] {
  return operations.filter((operation) => unshowableReason(operation) === null);
}

/**
 * L'opération choisie ne montre rien aux particuliers, et pourquoi ; `null`
 * quand elle leur est montrée. Le serveur échoue fermé : le catalogue entier ne
 * revient jamais seul.
 */
export function emptyShopWarning(
  key: string,
  operations: readonly CommerceOperationView[],
): string | null {
  const chosen = operations.find((operation) => operation.key === key);
  if (chosen === undefined) {
    return `L’opération choisie (« ${key} ») n’existe plus : les particuliers ne voient plus rien. Choisissez une autre opération, ou tout le catalogue.`;
  }
  const reason = unshowableReason(chosen);
  if (reason !== null) {
    return `L’opération « ${chosen.name.fr} » ${reason} : les particuliers ne voient plus rien. Choisissez une autre opération, ou tout le catalogue.`;
  }
  return chosen.state === 'preparing'
    ? `L’opération « ${chosen.name.fr} » n’est pas encore annoncée : les particuliers ne voient rien avant le ${formatInstant(chosen.announceFrom)}.`
    : null;
}

/** Ce que la confirmation annonce en ne montrant qu'une opération. */
export function operationAloneEffect(
  operation: CommerceOperationView,
  ordersOpen: boolean,
): string {
  const early =
    operation.state === 'preparing'
      ? ` Elle n’est pas encore annoncée : ils ne verront rien avant le ${formatInstant(operation.announceFrom)}.`
      : '';
  const orders = ordersOpen
    ? 'Leurs commandes sont ouvertes : ils ne pourront commander que ces articles, aux dates de l’opération.'
    : 'Leurs commandes restent fermées : ils ne pourront pas commander tant que vous ne les rouvrez pas, sauf exemption.';
  return `Les particuliers ne verront plus que l’opération « ${operation.name.fr} » et ses articles ; le reste du catalogue leur sera caché.${early} ${orders} Rien ne change pour les pros ni pour l’équipe.`;
}

/**
 * Ce que la confirmation annonce en revenant à tout le catalogue. Commandes
 * ouvertes, le geste met tout en vente : elle conseille de fermer d'abord.
 */
export function wholeCatalogueEffect(ordersOpen: boolean): string {
  return ordersOpen
    ? 'Attention : les commandes des particuliers sont ouvertes. Tout le catalogue sera aussitôt en vente pour eux, pas seulement montré. Pour l’éviter, annulez et fermez d’abord leurs commandes. Rien ne change pour les pros ni pour l’équipe.'
    : 'Les particuliers verront de nouveau tout le catalogue. Leurs commandes restent fermées : ils ne pourront pas commander tant que vous ne les rouvrez pas, sauf exemption. Rien ne change pour les pros ni pour l’équipe.';
}
