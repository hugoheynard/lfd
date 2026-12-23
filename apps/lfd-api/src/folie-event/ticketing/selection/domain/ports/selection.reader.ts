import type { SelectionSnapshot } from "../selection.js";

/**
 * **Une sélection, en lecture**, sans verrou : ce que l'écran de l'acheteur
 * relit, et ce qu'un geste lit avant de prendre ses verrous dans l'ordre.
 */
export abstract class SelectionReader {
  abstract byId(selectionId: string): Promise<SelectionSnapshot | null>;

  /** Celle que ce secret a ouverte ; `null` : il n'a jamais servi. */
  abstract bySecretHash(secretHash: string): Promise<SelectionSnapshot | null>;
}
