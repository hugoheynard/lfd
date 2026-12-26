import type { ClientNote, ClientNoteLine } from "@lfd/backoffice-contracts";

import type { OwnedOrder } from "../../../orders/domain/ports/order.reader.js";

/**
 * Un bon remis chiffré, et sur chaque ligne si elle est offerte par une offre cadeau —
 * absent sur un bon écrit avant la marque : on ne sait pas.
 */
export type HandedOverClientNote = Omit<ClientNote, "lines"> & {
  readonly lines: readonly (ClientNoteLine & { readonly gift?: boolean })[];
};

/**
 * **Les bons remis d'une commande, chiffrés comme le client les lit** — ce qui
 * a été livré, article par article, remises et port compris.
 *
 * Publié par les bons de livraison pour qui établit un papier sur le livré
 * (le reçu d'une vente à un particulier). Aucun mur ici : l'appelant a déjà lu
 * la commande derrière le sien, et la passe.
 */
export abstract class HandedOverClientNotesReader {
  /**
   * Du premier envoi au dernier ; vide si rien n'est remis.
   *
   * @throws {DeliveryNoteWithoutTermsError} un bon n'a pas son en-tête.
   */
  abstract notesOf(owned: OwnedOrder): Promise<readonly HandedOverClientNote[]>;
}
