import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";

/**
 * **Les bons qu'on peut pointer** : ceux, parmi ces identifiants, que la
 * facture par période prendrait — l'assiette de l'émission (soldés ou remis
 * non soldés, au compte, jamais facturés ni rangés en devis, comptes du
 * comptoir écartés), sans sa fenêtre. Un identifiant absent de la réponse
 * n'est dans aucune facture à venir.
 */
export abstract class PointableOrdersReader {
  abstract amongIds(orderIds: readonly string[]): Promise<readonly InvoiceableOrder[]>;
}
