/** D'où une commande en ligne peut partir : le stock du web, ou une boutique qui s'est ouverte. */
export interface StockSource {
  /** L'emplacement : c'est lui qu'une réservation vise. */
  readonly id: string;
  readonly name: string;
  readonly kind: "online" | "shop";
  /** Le client peut venir chercher sa commande ici. */
  readonly pickup: boolean;
  /** Une commande peut être expédiée d'ici. */
  readonly shipping: boolean;
}

/** Ce qu'une source offre d'un SKU à la vente en ligne. */
export interface AvailableStock {
  readonly source: StockSource;
  /** Physique − réservé − stock de sécurité, jamais négatif ; pour un kit virtuel, calculé sur ses composants. */
  readonly available: number;
  /**
   * Ce que le contingent de précommande laisse encore vendre ; `null` : pas de
   * précommande ouverte. Seul le stock du web en a, et jamais pour un kit virtuel.
   */
  readonly preorderable: number | null;
}

/**
 * **Ce que la boutique en ligne peut vendre** (`plan-stock.md`, § 7.2, § 7.4,
 * § 11), par lot de SKU et par source. La même règle que la réservation : ce
 * qui se lit ici ne se refuse pas à cause d'un panier échu. Deux kits virtuels
 * qui partagent un composant s'en disputent les pièces : leurs disponibles ne
 * s'additionnent pas.
 *
 * 🔴 **Aucun appelant à ce jour** (vérifié le 2026-12-16) : la boutique en
 * ligne n'a pas encore de plan. Elle devra dire au client d'où part sa commande
 * et relire ici avant de promettre : lire ne réserve rien (§ 12 bis).
 */
export abstract class AvailableStockReader {
  /** Chaque SKU demandé a une entrée par source ouverte, à zéro s'il n'y en a pas ; les sources dans l'ordre d'essai. */
  abstract availableOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly AvailableStock[]>>;
}
