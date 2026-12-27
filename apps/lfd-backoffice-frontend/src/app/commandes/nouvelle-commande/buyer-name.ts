import type { OrderEntryBuyer } from './order-entry-customer';

/**
 * Le nom d'une personne, ou son adresse quand elle n'en a pas encore ; « via »
 * son compte principal quand c'est lui qui lui donne sa place dans le site.
 */
export function buyerName(buyer: OrderEntryBuyer): string {
  const name = `${buyer.firstName} ${buyer.lastName}`.trim() || buyer.email;
  return buyer.via === undefined ? name : `${name}, via ${buyer.via.name}`;
}
