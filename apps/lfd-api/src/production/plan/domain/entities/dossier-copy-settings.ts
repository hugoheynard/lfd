import {
  DEFAULT_DOSSIER_COPIES,
  DOSSIER_PARTS,
  type DossierPart,
  MAX_DOSSIER_COPIES,
} from "../services/day-dossier-selection.js";
import { InvalidDossierCopiesError } from "../errors/dossier-copy-settings-errors.js";

/** Un nombre d'exemplaires par partie, toutes les parties nommées. */
export type DossierCopyCounts = Readonly<Record<DossierPart, number>>;

/**
 * **Les exemplaires du dossier, réglés pour la maison** (Réglages ›
 * Production). La fenêtre d'impression part de ces nombres, et le dossier
 * rangé à l'arrêt les applique : c'est le papier de référence de l'atelier.
 * Chaque nombre va de 1 à {@link MAX_DOSSIER_COPIES}.
 */
export class DossierCopySettings {
  private constructor(readonly copies: DossierCopyCounts) {}

  /** Personne ne l'a réglé : un exemplaire partout, deux BL. */
  static defaults(): DossierCopySettings {
    return new DossierCopySettings(DEFAULT_DOSSIER_COPIES);
  }

  /**
   * Les nombres posés à l'écran, ou relus de la base.
   *
   * @throws {InvalidDossierCopiesError} un nombre n'est pas un entier de 1 à 5.
   */
  static of(copies: DossierCopyCounts): DossierCopySettings {
    const invalid = DOSSIER_PARTS.filter((part) => !isCopyCount(copies[part]));
    if (invalid.length > 0) {
      throw new InvalidDossierCopiesError(invalid);
    }
    return new DossierCopySettings({
      cover: copies.cover,
      recap: copies.recap,
      calendar: copies.calendar,
      orders: copies.orders,
      deliveryNotes: copies.deliveryNotes,
      resupplies: copies.resupplies,
      functionSheets: copies.functionSheets,
      crates: copies.crates,
      pickupTable: copies.pickupTable,
    });
  }

  equals(other: DossierCopySettings): boolean {
    return DOSSIER_PARTS.every((part) => this.copies[part] === other.copies[part]);
  }
}

function isCopyCount(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= MAX_DOSSIER_COPIES;
}
