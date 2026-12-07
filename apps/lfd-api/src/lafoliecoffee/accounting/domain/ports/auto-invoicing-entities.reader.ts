/**
 * **Les entités dont l'émission automatique des factures est allumée** —
 * vivantes seulement, avec leur instant d'allumage : le passage de 23h55 ne
 * tente qu'elles, et chacune seulement pour les clôtures dont l'émission
 * tombe après cet instant. Relu à chaque passage, jamais mis en mémoire :
 * éteindre à 23h50 empêche l'émission de 23h55.
 */
export abstract class AutoInvoicingEntitiesReader {
  /** Identifiant de l'entité → instant d'allumage. */
  abstract enabled(): Promise<ReadonlyMap<string, Date>>;
}
