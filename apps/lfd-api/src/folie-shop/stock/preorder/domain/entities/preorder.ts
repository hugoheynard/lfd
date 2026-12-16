import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { itemRef, STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import {
  InvalidReservationHolderError,
  ReservationExpiryInPastError,
} from "../../../reservation/domain/errors/reservation-errors.js";
import { PreorderEndedError } from "../errors/preorder-errors.js";

/** Des valeurs écrites. Seule `live` pèse au contingent. */
export const PREORDER_STATES = ["live", "served", "released", "expired"] as const;
export type PreorderState = (typeof PREORDER_STATES)[number];

export interface PreorderSnapshot {
  readonly id: string;
  readonly orderLineRef: string;
  readonly locationId: string;
  readonly sku: string;
  readonly quantity: number;
  /** Les pièces arrivées, devenues une réservation du stock. */
  readonly served: number;
  readonly state: PreorderState;
  readonly expiresAt: Date | null;
  readonly placedAt: Date;
  readonly endedAt: Date | null;
}

const OPAQUE = /^\S+$/u;

/**
 * **Une précommande** (`plan-stock.md`, § 7.2) : des pièces pas encore arrivées,
 * promises à une ligne de commande. Une réception la sert, en entier ou en
 * partie ; servie en partie, elle garde son rang pour ce qui manque.
 */
export class Preorder {
  private constructor(private snapshot: PreorderSnapshot) {}

  /** @throws {InvalidReservationHolderError | InvalidStockQuantityError | ReservationExpiryInPastError} */
  static place(
    input: Pick<
      PreorderSnapshot,
      "id" | "orderLineRef" | "locationId" | "sku" | "quantity" | "expiresAt"
    >,
    now: Date,
  ): Preorder {
    if (!OPAQUE.test(input.orderLineRef)) {
      throw new InvalidReservationHolderError();
    }
    const sku = itemRef(input.sku);
    const { quantity, expiresAt } = input;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > STOCK_QUANTITY_MAX) {
      throw new InvalidStockQuantityError(sku, quantity);
    }
    if (expiresAt !== null && expiresAt.getTime() <= now.getTime()) {
      throw new ReservationExpiryInPastError(sku);
    }
    return new Preorder({
      ...{ ...input, sku, served: 0 },
      ...{ state: "live", placedAt: now, endedAt: null },
    });
  }

  static rehydrate(snapshot: PreorderSnapshot): Preorder {
    return new Preorder(snapshot);
  }

  get id(): string {
    return this.snapshot.id;
  }
  get orderLineRef(): string {
    return this.snapshot.orderLineRef;
  }
  get locationId(): string {
    return this.snapshot.locationId;
  }
  get sku(): string {
    return this.snapshot.sku;
  }
  get state(): PreorderState {
    return this.snapshot.state;
  }
  get expiresAt(): Date | null {
    return this.snapshot.expiresAt;
  }
  /** Les pièces qui ne sont pas encore arrivées ; zéro une fois terminée. */
  get waiting(): number {
    return this.state === "live" ? this.snapshot.quantity - this.snapshot.served : 0;
  }

  isDue(now: Date): boolean {
    return this.expiresAt !== null && this.expiresAt.getTime() <= now.getTime();
  }

  /** Sert jusqu'à `arrived` pièces. @returns combien elle en a pris. */
  serve(arrived: number, now: Date): number {
    const taken = Math.min(arrived, this.waiting);
    const served = this.snapshot.served + taken;
    this.snapshot = { ...this.snapshot, served };
    if (served === this.snapshot.quantity) {
      this.end("served", now);
    }
    return taken;
  }

  /** @returns les pièces qu'elle attendait encore : sa place au contingent. */
  release(now: Date): number {
    const { waiting } = this;
    this.end("released", now);
    return waiting;
  }

  /** @returns comme {@link release}. */
  expire(now: Date): number {
    const { waiting } = this;
    this.end("expired", now);
    return waiting;
  }

  toPersistence(): PreorderSnapshot {
    return this.snapshot;
  }

  private end(state: Exclude<PreorderState, "live">, now: Date): void {
    if (this.state !== "live") {
      throw new PreorderEndedError(this.orderLineRef);
    }
    this.snapshot = { ...this.snapshot, state, endedAt: now };
  }
}
