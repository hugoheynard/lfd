import { EXTERNAL_ORDER_NUMBER_MAX_LENGTH } from "@lfd/contracts";

import { InvalidExternalOrderNumberError } from "../errors/external-order-number-errors.js";

/** Imprimable : ni caractère de contrôle, ni retour à la ligne. */
const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * **La référence de commande donnée par le client** (plan
 * `reference-de-commande-du-client.md`, § 2) : le numéro de son bon de
 * commande, recopié sur nos papiers. Une forme LARGE, jamais le format d'un
 * logiciel en dur : texte rogné, de 1 à 50 caractères imprimables. Aucune
 * unicité — un même bon du client peut couvrir plusieurs livraisons.
 *
 * L'image en base est le CHECK `orders_external_order_number_shape`.
 */
export class ExternalOrderNumber {
  private constructor(readonly value: string) {}

  /**
   * Une référence saisie ; `null` quand le champ est absent ou vide une fois
   * rogné.
   *
   * @throws {InvalidExternalOrderNumberError} trop longue, ou un caractère non imprimable.
   */
  static entered(raw: string | null | undefined): ExternalOrderNumber | null {
    const value = (raw ?? "").trim();
    if (value === "") {
      return null;
    }
    if (value.length > EXTERNAL_ORDER_NUMBER_MAX_LENGTH) {
      throw new InvalidExternalOrderNumberError(
        `au plus ${String(EXTERNAL_ORDER_NUMBER_MAX_LENGTH)} caractères`,
      );
    }
    if (CONTROL_CHARACTER.test(value)) {
      throw new InvalidExternalOrderNumberError(
        "un caractère n'est pas imprimable (un retour à la ligne ?)",
      );
    }
    return new ExternalOrderNumber(value);
  }

  /** Relit la colonne rangée ; `null` quand elle ne porte rien. */
  static stored(value: string | null): ExternalOrderNumber | null {
    return ExternalOrderNumber.entered(value);
  }

  sameAs(other: ExternalOrderNumber | null): boolean {
    return other !== null && this.value === other.value;
  }
}
