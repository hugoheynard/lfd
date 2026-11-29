/** Ce que la règle lit d'une commande de la file. */
export interface CounterReadinessSource {
  /** Prise sur la vitrine du point : le fournil ne la voit pas. */
  readonly fromShelf: boolean;
  /** Quand le fournil l'a déclarée prête, ou `null`. */
  readonly readyAt: Date | null;
  /** Passée le. */
  readonly placedAt: Date;
}

/**
 * **Quand une commande est-elle prête pour le comptoir ?** (plan
 * `documentation/commandes/passation/plan-retrait-du-jour-sur-stock.md`,
 * § 3.4).
 *
 * - Fabriquée : quand le fournil l'a déclarée prête (`readyAt`).
 * - Prise en vitrine : quand tous ses produits sont préparés en boutique. La
 *   préparation se fait **d'office à la saisie** (Hugo, 2026-11-29 : « all
 *   green pour le moment ») : chaque produit est compté préparé à l'instant
 *   où la commande est passée, donc la commande l'est aussi.
 *
 * C'est ce qui fait dire « Prête » à la file d'une commande sur stock, et qui
 * impute au client — pas à la cuisine — un retrait qui tarde : la marchandise
 * était là depuis la saisie. Le jour où la boutique cochera chaque produit à
 * la main, c'est ici que l'instant de la dernière coche remplacera la saisie.
 */
export function counterReadyAtOf(entry: CounterReadinessSource): Date | null {
  return entry.fromShelf ? entry.placedAt : entry.readyAt;
}
