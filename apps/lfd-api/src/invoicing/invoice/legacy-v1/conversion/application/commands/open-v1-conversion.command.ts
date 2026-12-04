/**
 * Ouvre la conversion des pièces v1 pour deux heures, et efface l'essai
 * précédent (`plan-conversion-au-back-office.md`, § 4). Une fois par
 * intention : un double clic n'ouvre qu'une fois.
 */
export class OpenV1ConversionCommand {
  constructor(
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
