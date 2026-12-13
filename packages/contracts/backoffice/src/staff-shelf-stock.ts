import type { ResupplyReceiptLineView } from "./resupply-receipt.js";

/**
 * **Le reste du jour à une vitrine**, lu par la saisie de l'équipe
 * (`GET /admin/orders/shelf-stock/:siteId`) pour borner le catalogue d'une
 * commande sur stock — retrait ou livraison.
 *
 * Servi sous le droit de la passation (`b2b_place_order:write`) plutôt que
 * sous celui du comptoir : un commercial qui peut passer la commande doit voir
 * ce qu'elle peut prendre. Le jour est toujours aujourd'hui, heure de Paris.
 * La passation reste seule juge, sous verrou.
 */
export interface StaffShelfStockView {
  /** Le reste par article et unité : reçus réceptionnés − prélèvements sur stock. */
  readonly stock: readonly ResupplyReceiptLineView[];
  /**
   * Le réglage « vendre sans le stock reçu » de ce point (Réglages ›
   * Comptoir) : allumé, la saisie de l'équipe — comptoir ou commercial —
   * passe au-delà du reste (décidé par Hugo le 2026-12-13), et l'écran ne
   * borne plus le catalogue.
   */
  readonly immediateWithoutStock: boolean;
}
