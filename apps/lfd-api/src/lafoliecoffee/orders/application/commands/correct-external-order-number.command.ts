import type { ExternalNumberCorrectionAuthor } from "../../domain/events/order-external-number-corrected.event.js";

/**
 * **Corriger la référence de commande du client** (plan
 * `plan-numero-de-commande-externe.md`, X5 et Q3), tant que la comptabilité
 * n'a pas pris la commande. `null` ou vide l'efface. L'auteur est une fiche
 * de l'équipe (reçue de la porte staff) ou le client connecté (reçu du
 * `Principal`) ; le client ne corrige que sous son mur.
 */
export class CorrectExternalOrderNumberCommand {
  constructor(
    readonly orderId: string,
    readonly author: ExternalNumberCorrectionAuthor,
    readonly externalOrderNumber: string | null,
  ) {}
}
