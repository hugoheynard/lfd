/**
 * **Le nom d'un point de retrait qui se choisit encore** — déclaré par les
 * événements, implémenté par le commerce (`pickup-addresses`).
 */
export abstract class EventPickupPoints {
  /** `null` : point inconnu, archivé, ou qui ne remet pas de commandes. */
  abstract nameOf(pickupAddressId: string): Promise<string | null>;
}
