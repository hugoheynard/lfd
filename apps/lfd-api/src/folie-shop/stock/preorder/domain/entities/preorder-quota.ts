import { STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import {
  InvalidPreorderCapError,
  PreorderCapBelowReservedError,
  PreorderCapExceedsIncomingError,
  PreorderUnavailableError,
} from "../errors/preorder-errors.js";

export interface PreorderQuotaSnapshot {
  readonly locationId: string;
  readonly sku: string;
  /** Les pièces à venir que la boutique a le droit de vendre ; zéro : fermé. */
  readonly cap: number;
  /** Les pièces déjà précommandées, et pas encore arrivées. */
  readonly reserved: number;
}

/** Ce qui arrive à l'entrepôt qui héberge l'en-ligne, lu au moment du geste. */
export interface IncomingRoof {
  readonly warehouse: string;
  readonly incoming: number;
  /** Les autres contingents ouverts sur le même à venir. */
  readonly otherCaps: number;
}

/** Le plafond avant et après un geste. */
export interface CapChange {
  readonly from: number;
  readonly to: number;
}

/**
 * **Le contingent de précommande** d'un article au stock du web (`plan-stock.md`,
 * § 7.2) : ce que la boutique peut vendre de ce qui arrive. Il ne s'ouvre pas
 * au-delà de l'à venir, et ne descend jamais sous ce que des clients ont
 * précommandé.
 *
 * À charger verrouillé : deux précommandes sur la dernière place se rangent
 * l'une derrière l'autre.
 */
export class PreorderQuota {
  private constructor(private state: PreorderQuotaSnapshot) {}

  /** Un article que personne n'a ouvert. */
  static closed(locationId: string, sku: string): PreorderQuota {
    return new PreorderQuota({ locationId, sku, cap: 0, reserved: 0 });
  }

  static rehydrate(snapshot: PreorderQuotaSnapshot): PreorderQuota {
    return new PreorderQuota(snapshot);
  }

  get locationId(): string {
    return this.state.locationId;
  }
  get sku(): string {
    return this.state.sku;
  }
  get cap(): number {
    return this.state.cap;
  }
  get reserved(): number {
    return this.state.reserved;
  }

  /**
   * Ouvre, relève ou baisse. Baisser se peut toujours, même quand l'à venir a
   * fondu entre-temps : c'est le geste de sortie. @returns `null` si rien ne change.
   *
   * @throws {InvalidPreorderCapError | PreorderCapBelowReservedError}
   * @throws {PreorderCapExceedsIncomingError} l'ouvrir ou le relever au-delà de ce qui arrive.
   */
  setCap(cap: number, roof: IncomingRoof): CapChange | null {
    if (!Number.isInteger(cap) || cap < 1 || cap > STOCK_QUANTITY_MAX) {
      throw new InvalidPreorderCapError(this.sku);
    }
    if (cap < this.reserved) {
      throw new PreorderCapBelowReservedError(this.sku, this.reserved);
    }
    if (cap > this.cap && cap > roof.incoming - roof.otherCaps) {
      const { warehouse, incoming, otherCaps } = roof;
      throw new PreorderCapExceedsIncomingError(this.sku, warehouse, cap, incoming, otherCaps);
    }
    return this.moveCap(cap);
  }

  /** N'en vend plus : le plafond descend à ce qui est déjà promis. @returns `null` si rien ne change. */
  close(): CapChange | null {
    return this.moveCap(this.reserved);
  }

  /** @throws {PreorderUnavailableError} fermé, ou plus assez de place. */
  promise(quantity: number): void {
    const left = this.cap - this.reserved;
    if (quantity > left) {
      throw new PreorderUnavailableError(this.sku, left);
    }
    this.state = { ...this.state, reserved: this.reserved + quantity };
  }

  /** Une précommande relâchée ou échue rend sa place. */
  giveBack(quantity: number): void {
    this.state = { ...this.state, reserved: this.reserved - quantity };
  }

  /**
   * Des précommandes sont servies : le plafond baisse AVEC le réservé. Sans
   * cela, la place rendue vendrait d'avance des pièces déjà arrivées et déjà
   * promises.
   */
  serve(quantity: number): void {
    this.state = {
      ...this.state,
      cap: this.cap - quantity,
      reserved: this.reserved - quantity,
    };
  }

  toPersistence(): PreorderQuotaSnapshot {
    return this.state;
  }

  private moveCap(cap: number): CapChange | null {
    const from = this.cap;
    if (cap === from) {
      return null;
    }
    this.state = { ...this.state, cap };
    return { from, to: cap };
  }
}
