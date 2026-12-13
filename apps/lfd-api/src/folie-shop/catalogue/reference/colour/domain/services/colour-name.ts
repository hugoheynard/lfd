import type { LocalizedText } from "../../../../shared/domain/localized-text.js";
import { textKey } from "../../../../shared/domain/text-key.js";
import { ColourNameTakenError } from "../errors/colour-errors.js";

/**
 * La **clé d'unicité** du nom d'une couleur : la clé de son français
 * (`textKey` : sans accents, en minuscules, espaces resserrés). « Écru » et « ecru », « Bleu  nuit » et
 * « bleu nuit » sont la même couleur pour qui la choisit dans une liste.
 *
 * C'est aussi ce que la base tient unique (`colour.name_key`) : le domaine et
 * la contrainte comparent la même chose.
 */
export function colourNameKey(name: LocalizedText): string {
  return textKey(name.fr);
}

/** Ce qu'il faut savoir de la couleur qui porte déjà un nom. */
export interface ColourNameHolder {
  readonly id: string;
  readonly status: "active" | "archived";
}

/**
 * Refuse un nom déjà porté par une AUTRE couleur non supprimée, en disant
 * laquelle (en service ou archivée) et que faire.
 *
 * @param selfId la couleur qu'on renomme : son propre nom ne la gêne pas.
 * @throws {ColourNameTakenError}
 */
export function assertColourNameFree(
  name: LocalizedText,
  holder: ColourNameHolder | null,
  selfId: string | null,
): void {
  if (holder !== null && holder.id !== selfId) {
    throw new ColourNameTakenError(name.fr, holder.status);
  }
}
