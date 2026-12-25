import type { ChosenOperation } from "../public-operation-choice.js";

/**
 * Ce que le réglage lit d'une opération **au moment de la choisir** pour les
 * particuliers, masquée ou archivée comprise. Distinct de `PublicOperationReader`
 * (ISP) : l'écran de l'équipe choisit, la passation vend.
 */
export abstract class ChosenOperationReader {
  /** `null` = aucune opération ne porte cette clé. */
  abstract find(key: string): Promise<ChosenOperation | null>;
}
