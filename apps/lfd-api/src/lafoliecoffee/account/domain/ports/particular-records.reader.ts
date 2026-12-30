import type { ParticularRecord } from "./particular-finder.js";

/**
 * Port de **lecture** : les fiches de ces particuliers, par lot, pour qui tient
 * leurs identifiants (les brouillons de commande). Déclaré et implémenté par
 * `account`, qui possède `users`.
 */
export abstract class ParticularRecordsReader {
  /**
   * Une fiche par identifiant. Absente de la carte : inconnue, désactivée, ou
   * rattachée depuis à une société — ce n'est plus un particulier.
   */
  abstract recordsOf(userIds: readonly string[]): Promise<ReadonlyMap<string, ParticularRecord>>;
}
