import type { LegalContentInput } from "../../text/domain/legal-content.js";
import type { LegalTextRef } from "../legal-text-ref.js";

/**
 * **Écrire et publier un texte légal**, pour l'application qui le tient.
 *
 * 🔴 SANS mur ni droit : l'application a déjà vérifié que la personne peut écrire ce
 * texte. Joué dans la transaction de l'appelant, qui inscrit son propre fait au journal.
 */
export abstract class LegalTexts {
  /** @returns `false` : le brouillon disait déjà cela. */
  abstract write(ref: LegalTextRef, content: LegalContentInput, version: number): Promise<boolean>;

  /** @returns le numéro de la version publiée. */
  abstract publish(ref: LegalTextRef, version: number, staffUserId: string): Promise<number>;
}
