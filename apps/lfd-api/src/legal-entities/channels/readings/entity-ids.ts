/**
 * **Toutes les entités, archivées comprises** — leurs identifiants seulement.
 *
 * Pour qui juge un payeur « chez chaque entité » (le moyen d'encaissement
 * d'un payeur au virement) : une entité archivée garde ses segments, et la
 * question porte sur toutes. Qui ne veut que celles en service lit
 * `EntitiesInService`.
 */
export abstract class EntityIds {
  abstract all(): Promise<readonly string[]>;
}
