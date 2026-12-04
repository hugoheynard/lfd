import type { DeclareLegalEntityPayload } from "@lfd/contracts";

/**
 * **Déclarer une société** — le geste que l'application demande au bloc
 * quand elle ouvre une entité émettrice (`plan-legal-entities.md`, § 9 bis a).
 *
 * Joué **dans l'unité de travail de l'appelant** : l'application y crée aussi
 * la facturation et les réglages du prélèvement de l'entité, et une entité
 * sans eux n'aurait ni préfixe ni instantané de créancier. Le bloc valide
 * l'identité (SIREN, adresse, capital), frappe l'identifiant, écrit la ligne
 * et publie `legal_entity.declared` ; il ne sait rien des réglages.
 */
export abstract class LegalEntities {
  /**
   * @returns l'identifiant de l'entité déclarée, et son nom tel qu'écrit.
   * @throws la `DomainError` de la donnée mal formée (400).
   */
  abstract declare(
    declaration: DeclareLegalEntityPayload,
  ): Promise<{ readonly id: string; readonly name: string }>;
}
