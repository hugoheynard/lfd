import {
  localizedText,
  type LocalizedInput,
  type LocalizedText,
} from "../../../../shared/domain/localized-text.js";
import { InvalidMeasurementError } from "../errors/size-chart-errors.js";

/**
 * Une **mesure du guide des tailles** (tour de poitrine, longueur dos) : un
 * nom traduisible et une valeur en millimètres, exacte ou en fourchette.
 *
 * Une valeur exacte est une fourchette fermée sur elle-même (`minMm === maxMm`) :
 * une seule forme à ranger et à afficher, et la boutique écrit « 520 mm » ou
 * « 500–540 mm » d'après l'égalité. Des entiers en millimètres, jamais de
 * flottant en centimètres : un arrondi ne s'invite pas dans un guide.
 */
export class Measurement {
  private constructor(
    readonly name: LocalizedText,
    readonly minMm: number,
    readonly maxMm: number,
  ) {}

  /**
   * @param maxMm absent pour une valeur exacte.
   * @throws {InvalidLocalizedTextError} un nom sans français.
   * @throws {InvalidMeasurementError} une valeur négative, non entière, ou une fourchette inversée.
   */
  static of(name: LocalizedInput, minMm: number, maxMm: number = minMm): Measurement {
    const text = localizedText("nom de la mesure", name);
    for (const value of [minMm, maxMm]) {
      if (!Number.isInteger(value) || value < 0) {
        throw new InvalidMeasurementError(
          `« ${text.fr} » vaut ${String(value)}, qui n'est pas un nombre entier positif ou nul`,
        );
      }
    }
    if (minMm > maxMm) {
      throw new InvalidMeasurementError(
        `« ${text.fr} » va de ${String(minMm)} à ${String(maxMm)} mm, le minimum dépasse le maximum`,
      );
    }
    return new Measurement(text, minMm, maxMm);
  }

  get isExact(): boolean {
    return this.minMm === this.maxMm;
  }
}
