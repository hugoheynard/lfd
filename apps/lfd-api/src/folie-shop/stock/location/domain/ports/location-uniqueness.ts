/**
 * Les deux unicités qui portent sur plusieurs emplacements : un seul transit
 * pour la société, un seul en-ligne actif par entrepôt (`plan-stock.md`,
 * § 13). Le geste les vérifie pour refuser lisiblement ; la base les tient
 * pour deux ouvertures simultanées.
 */
export abstract class LocationUniqueness {
  abstract transitExists(): Promise<boolean>;

  abstract hasActiveOnline(hostId: string): Promise<boolean>;
}
