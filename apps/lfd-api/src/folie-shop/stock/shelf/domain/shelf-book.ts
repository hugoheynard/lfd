import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import type { StockReservationKey } from "../../reservation/domain/ports/reserved-stock.js";

/** Ce qu'un emplacement a d'un article à une adresse. */
export interface ShelfHolding {
  readonly locationId: string;
  readonly onHand: number;
  /** Déjà dans le carton d'un transfert préparé, et encore au solde jusqu'à son départ. */
  readonly picked: number;
}

/** Un article à une adresse, pour tous ceux qui la partagent : un entrepôt et l'en-ligne qu'il héberge. */
export interface Shelf {
  readonly binId: string;
  readonly binCode: string;
  /** L'adresse de naissance de l'emplacement (`GENERAL`). */
  readonly founding: boolean;
  readonly sku: string;
  readonly holdings: readonly ShelfHolding[];
  /** Combien d'ajustements d'inventaire le registre y porte : il ne fait que croître. */
  readonly corrections: number;
  /**
   * Quand des pièces y sont entrées ou en sont sorties pour la dernière fois :
   * un mouvement du registre, ou un carton de transfert. Une allocation n'y
   * change rien : la pièce change de main, pas de place. Absent : jamais.
   */
  readonly lastMovedAt?: Date | null;
}

/** Les pièces qu'on trouverait sur l'étagère : le solde, moins ce qui est dans un carton. */
export function shelfBalance(shelf: Pick<Shelf, "holdings">): number {
  return shelf.holdings.reduce((sum, held) => sum + held.onHand - held.picked, 0);
}

/**
 * **Les étagères d'un emplacement, telles que le système les croit**
 * (`plan-stock.md`, § 5.3, § 5.8), lues en un instant. Ce qui n'y est pas
 * vaut zéro.
 */
export class ShelfBook {
  private readonly byKey: ReadonlyMap<string, Shelf>;

  constructor(readonly shelves: readonly Shelf[]) {
    this.byKey = new Map(shelves.map((shelf) => [shelfKey(shelf.binId, shelf.sku), shelf]));
  }

  balanceAt(binId: string, sku: string): number {
    const shelf = this.byKey.get(shelfKey(binId, sku));
    return shelf === undefined ? 0 : shelfBalance(shelf);
  }

  correctionsAt(binId: string, sku: string): number {
    return this.byKey.get(shelfKey(binId, sku))?.corrections ?? 0;
  }

  /** Vrai si des pièces y ont bougé à cet instant ou après. */
  movedSince(binId: string, sku: string, since: Date): boolean {
    const movedAt = this.byKey.get(shelfKey(binId, sku))?.lastMovedAt ?? null;
    return movedAt !== null && movedAt >= since;
  }

  holdingsAt(binId: string, sku: string): readonly ShelfHolding[] {
    return this.byKey.get(shelfKey(binId, sku))?.holdings ?? [];
  }

  /** Ce qu'un emplacement peut y prendre : ses pièces, hors carton. */
  freeAt(binId: string, sku: string, locationId: string): number {
    const held = this.holdingsAt(binId, sku).find((holding) => holding.locationId === locationId);
    return held === undefined ? 0 : Math.max(held.onHand - held.picked, 0);
  }

  /** Le physique d'un article à un emplacement, toutes adresses confondues. */
  onHandOf(sku: string, locationId: string): number {
    return this.shelves
      .filter((shelf) => shelf.sku === sku)
      .flatMap((shelf) => shelf.holdings)
      .filter((holding) => holding.locationId === locationId)
      .reduce((sum, holding) => sum + holding.onHand, 0);
  }

  /** Chaque ligne de solde qui tient un de ces articles ici : où une réservation peut peser. */
  keysOf(skus: ReadonlySet<string>): readonly StockReservationKey[] {
    return this.shelves
      .filter((shelf) => skus.has(shelf.sku))
      .flatMap(({ sku, holdings }) =>
        holdings.map(({ locationId }) => ({ locationId, itemRef: sku, lotRef: NO_LOT })),
      );
  }
}

export function shelfKey(binId: string, sku: string): string {
  return `${binId}\u0000${sku}`;
}
