import type { LegalEntity } from "../domain/entities/legal-entity.js";
import { LegalEntityNotFoundError } from "../domain/errors/legal-entity-errors.js";
import type { LegalEntityRepository } from "../domain/ports/legal-entity.repository.js";

/**
 * Charge l'entité, ou refuse en 404. Le refus a une seule forme parce qu'il
 * est écrit une seule fois : il nomme l'identifiant demandé.
 */
export async function loadOrFail(
  repository: LegalEntityRepository,
  legalEntityId: string,
): Promise<LegalEntity> {
  const entity = await repository.load(legalEntityId);
  if (entity === null) {
    throw new LegalEntityNotFoundError(legalEntityId);
  }
  return entity;
}

/**
 * La clé de stockage du logo — **ancrée sur l'entité**, jamais composée à partir
 * d'une donnée reçue. C'est le mur du stockage : un appelant ne choisit pas
 * l'objet qu'il écrit, il nomme une entité, et la clé s'en déduit. Un
 * remplacement reste donc un remplacement — même entité, même clé.
 *
 * Sans extension : le type réel est relu dans les octets au moment de servir.
 */
export function legalEntityLogoKey(legalEntityId: string): string {
  return `legal-entities/${legalEntityId}/logo`;
}
