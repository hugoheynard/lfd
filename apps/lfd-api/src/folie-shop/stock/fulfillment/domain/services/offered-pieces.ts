import type { ReservedBalance } from "../../../reservation/domain/ports/reserved-stock.js";

/**
 * **Ce que chaque source offre encore au web**, sur des soldes verrouillés : le
 * physique, moins le réservé, moins son stock de sécurité (`plan-stock.md`,
 * § 7.4). Se vide au fil des lignes qu'on lui prend.
 */
export class OfferedPieces {
  private readonly left = new Map<string, number>();

  constructor(
    sources: readonly { readonly id: string; readonly safetyStock: number }[],
    balances: readonly ReservedBalance[],
  ) {
    for (const { locationId, itemRef, onHand, reserved } of balances) {
      const source = sources.find(({ id }) => id === locationId);
      if (source !== undefined) {
        this.left.set(keyOf(locationId, itemRef), onHand - reserved - source.safetyStock);
      }
    }
  }

  /** Nul ou négatif : rien à offrir. */
  of(sourceId: string, sku: string): number {
    return this.left.get(keyOf(sourceId, sku)) ?? 0;
  }

  take(sourceId: string, sku: string, quantity: number): void {
    this.left.set(keyOf(sourceId, sku), this.of(sourceId, sku) - quantity);
  }
}

const keyOf = (sourceId: string, sku: string): string => `${sourceId}\u0000${sku}`;
