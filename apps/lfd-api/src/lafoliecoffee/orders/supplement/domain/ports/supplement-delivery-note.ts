/**
 * **Le bon de livraison d'un complément naît remis**
 * (`plan-pointage-avant-facture.md`, § 35, § 4, et § 36 : « un `handOver`
 * strict ») — déclaré par les commandes, implémenté par les bons de livraison.
 *
 * Dans l'unité de travail de l'appelant, la commande déjà marquée remise : le
 * BL-1 est créé remis, à l'instant et au jour de réception de la commande,
 * puis le solde se pose. Strict : un BL qui n'est pas créé, ou un solde qui
 * ne se pose pas, lèvent — jamais un complément soldé sans bon, ni un bon
 * sans solde.
 */
export abstract class SupplementDeliveryNote {
  /** @throws {TechnicalError} le bon n'a pas été créé remis, ou le solde n'est pas posé. */
  abstract handOverBorn(orderId: string): Promise<void>;
}
