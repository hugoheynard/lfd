/**
 * Port **StampedStore** — garder une réponse sous sa clé versionnée.
 *
 * La clé porte déjà le sujet, l'audience et l'estampille : on n'invalide
 * jamais, une écriture fait changer la clé et l'ancienne meurt par éviction —
 * d'où l'absence de durée de vie, qu'un magasin partagé ajoutera dans son
 * adaptateur
 * (plan `documentation/caching-usage/plan-l-estampille-generique.md`, § 6).
 * C'est ce qui rend le magasin remplaçable — la mémoire de l'instance
 * aujourd'hui, un magasin partagé demain — sans toucher aux caches déclarés.
 *
 * La recharge est **partagée** : deux appels simultanés sur une même clé ne
 * chargent qu'une fois, l'autre attend la même réponse.
 */
export abstract class StampedStore {
  /**
   * La réponse gardée sous `key`, ou celle que `load` rend — gardée alors.
   * `loaded` dit si CET appel a chargé.
   *
   * Une erreur de `load` remonte telle quelle, sans enveloppe : sa catégorie
   * décide du statut HTTP, et rien n'est gardé. Une réponse que `keep`
   * refuse est rendue sans être gardée.
   */
  abstract getOrLoad<V>(
    key: string,
    load: () => Promise<V>,
    keep?: (value: V) => boolean,
  ): Promise<{ readonly value: V; readonly loaded: boolean }>;

  /**
   * **Plusieurs clés d'un coup** : celles qu'il garde, servies ; celles dont
   * une recharge est en vol, attendues ; toutes les autres chargées en UN
   * appel à `loadMany`, qui rend une réponse pour chacune. Une liste de N
   * clés coûte donc au plus une lecture, quel que soit N.
   *
   * Une erreur de `loadMany` remonte telle quelle, et rien n'est gardé.
   *
   * @throws {StampedBatchIncompleteError} `loadMany` a oublié une clé.
   */
  abstract getOrLoadMany<V>(
    keys: readonly string[],
    loadMany: (missing: readonly string[]) => Promise<ReadonlyMap<string, V>>,
    keep?: (value: V) => boolean,
  ): Promise<ReadonlyMap<string, { readonly value: V; readonly loaded: boolean }>>;

  /** Oublie tout. Réservé à la remise à zéro des tests. */
  abstract clear(): Promise<void>;
}

/**
 * Port **StampedStores** — ouvre un magasin par cache, borné à sa capacité.
 *
 * Séparé du magasin (ISP) : un cache ne fait que lire et ranger, seul le
 * registre en ouvre.
 */
export abstract class StampedStores {
  /** Un magasin neuf qui garde au plus `capacity` réponses. */
  abstract open(name: string, capacity: number): StampedStore;
}
