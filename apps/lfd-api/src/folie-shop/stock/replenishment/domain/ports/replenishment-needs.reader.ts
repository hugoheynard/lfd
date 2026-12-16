import type { ReplenishmentPosition } from "../entities/replenishment-levels.js";

/** Un point de vente dont un article passe sous son minimum. */
export interface ShortShelf extends ReplenishmentPosition {
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: "shop" | "online";
  /** L'entrepôt qui héberge un en-ligne ; `null` pour une boutique. */
  readonly hostId: string | null;
  readonly sku: string;
  readonly minimum: number;
  readonly target: number;
}

/** Ce qu'un entrepôt peut encore envoyer d'un article. */
export interface WarehouseOffer {
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly sku: string;
  /** Son disponible, moins ce que des brouillons en emportent déjà. */
  readonly pieces: number;
}

export interface ReplenishmentNeeds {
  readonly short: readonly ShortShelf[];
  readonly offers: readonly WarehouseOffer[];
  /** Il reste des articles au-delà de ceux-ci : les servir d'abord. */
  readonly truncated: boolean;
}

/**
 * **Ce qui manque et ce qu'on peut envoyer** (`plan-stock.md`, § 10.1), en
 * **une instruction** : entre deux lectures, un brouillon préparé compterait
 * deux fois, ou pas du tout.
 *
 * Seuls les emplacements en service comptent. Un article est rendu avec tous
 * les points de vente qui en manquent, ou pas du tout : le partage d'un stock
 * rare demande de les voir tous.
 */
export abstract class ReplenishmentNeedsReader {
  abstract read(): Promise<ReplenishmentNeeds>;
}
