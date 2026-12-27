/**
 * La clé d'état de navigation posée par la liste des commandes en ouvrant une
 * commande (`router.navigate(…, { state })`).
 *
 * Le détail la lit pour savoir que son retour peut **remonter l'historique** :
 * l'entrée précédente est alors la liste, avec ses filtres dans l'adresse.
 * `fold-back-link` ne transmet pas de `queryParams` à son `routerLink`
 * (vérifié dans `fold-ng.d.ts` le 2026-10-12) ; sans cette clé, un retour par
 * lien perdrait les filtres. Ouverte autrement (un lien partagé, un autre
 * écran), la commande revient à la liste nue.
 */
export const FROM_ORDER_LIST = 'fromOrderList';

/** La même clé, posée par Commercial › Relances. */
export const FROM_REMINDERS = 'fromReminders';

/** Le nom du retour par l'historique ; `null` : ouverte autrement, retour à la liste nue. */
export function historyBackLabel(state: unknown): string | null {
  if (cameFrom(state, FROM_ORDER_LIST)) return 'Toutes les commandes';
  return cameFrom(state, FROM_REMINDERS) ? 'Relances' : null;
}

function cameFrom(state: unknown, key: string): boolean {
  return (
    typeof state === 'object' && state !== null && (state as Record<string, unknown>)[key] === true
  );
}
