import { searchBy } from '@lfd/contracts/text-search';
import type { CounterCustomerCard } from '@lfd/backoffice-contracts';

/**
 * La **recherche d'un client au comptoir**, sur les cinq champs de sa carte :
 * raison sociale, enseigne, référence, SIRET — et l'identifiant, qu'un futur
 * QR d'identification portera.
 *
 * Pas de propriétaire de l'espace, à la différence de la liste des comptes :
 * la carte du comptoir ne le porte pas, et c'est voulu (plan
 * `architecture-commande-au-comptoir.md`).
 */
export function searchCounterCards(
  cards: readonly CounterCustomerCard[],
  query: string,
): readonly CounterCustomerCard[] {
  return searchBy(cards, query, (card) => [
    card.name,
    card.tradeName,
    card.reference,
    // Chiffres collés : un SIRET se dicte par groupes, et chaque groupe s'y trouve.
    card.siret.replace(/\D/g, ''),
    card.id,
  ]);
}
