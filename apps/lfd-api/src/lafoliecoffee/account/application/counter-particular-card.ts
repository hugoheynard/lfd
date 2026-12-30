import type { CounterParticularCard } from "@lfd/backoffice-contracts";

import type { ParticularRecord } from "../domain/ports/particular-finder.js";
import { maskEmail, maskPhone } from "../domain/services/particular-contact-mask.js";

/**
 * Un particulier tel que le comptoir le montre : les coordonnées sortent
 * masquées, un vendeur reconnaît, il ne relève pas. Partagé par la recherche et
 * la liste des brouillons, pour qu'aucune des deux n'oublie le masque.
 */
export function counterParticularCardOf(
  record: ParticularRecord,
  noShowCount: number,
): CounterParticularCard {
  return {
    id: record.id,
    firstName: record.firstName,
    lastName: record.lastName,
    maskedEmail: record.email === null ? "" : maskEmail(record.email),
    hasEmail: record.email !== null,
    maskedPhone: maskPhone(record.phone),
    connectable: record.connectable,
    noShowCount,
  };
}
