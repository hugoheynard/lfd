import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { itemRef, NO_LOT, STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import {
  InvalidReservationHolderError,
  ReservationExpiryInPastError,
  ReservationNotDueError,
  ReservationNotLiveError,
} from "../errors/reservation-errors.js";

/** Les états d'une réservation (§ 5.4) : des valeurs écrites. Seule `live` pèse dans le réservé. */
export const RESERVATION_STATES = ["live", "consumed", "released", "expired"] as const;
export type ReservationState = (typeof RESERVATION_STATES)[number];

/**
 * Le **détenteur opaque** d'une réservation : un panier, un transfert préparé,
 * une précommande. Le stock ne le lit jamais ; il le rend à qui le nomme.
 */
export interface StockReservationHolder {
  readonly type: string;
  readonly id: string;
}

/** Le détenteur, tel qu'un message le nomme. */
export function describeHolder(holder: StockReservationHolder): string {
  return `« ${holder.type} ${holder.id} »`;
}

export interface StockReservationSnapshot {
  readonly id: string;
  readonly holder: StockReservationHolder;
  readonly locationId: string;
  readonly itemRef: string;
  readonly lotRef: string;
  readonly quantity: number;
  readonly expiresAt: Date | null;
  readonly state: ReservationState;
  readonly placedAt: Date;
  readonly endedAt: Date | null;
}

export interface PlaceReservationInput {
  readonly id: string;
  readonly holder: StockReservationHolder;
  readonly locationId: string;
  readonly itemRef: string;
  readonly lotRef?: string | undefined;
  readonly quantity: number;
  readonly expiresAt: Date | null;
}

const OPAQUE = /^\S+$/u;

/**
 * **Une réservation** — la promesse d'une quantité d'un article à un
 * emplacement (`plan-stock.md`, § 5.4).
 *
 * Elle naît `live` et n'en sort qu'une fois : consommée (la pièce part),
 * relâchée (le panier est abandonné), ou expirée (l'échéance est passée).
 * L'agrégat refuse toute transition depuis un autre état ; l'adaptateur la
 * rejoue en base sous la même condition, parce que le cron, la relâche
 * opportuniste et la consommation peuvent se croiser sur la même ligne.
 */
export class StockReservation {
  private constructor(
    private readonly snapshot: Omit<StockReservationSnapshot, "state" | "endedAt">,
    private currentState: ReservationState,
    private endedAtValue: Date | null,
  ) {}

  /**
   * @throws {InvalidReservationHolderError} un détenteur sans type ou sans identifiant.
   * @throws {InvalidItemRefError} une référence d'article vide ou à espace.
   * @throws {InvalidStockQuantityError} une quantité qui n'est pas un entier de 1 à 2 147 483 647.
   * @throws {ReservationExpiryInPastError} une échéance qui n'est pas après la pose.
   */
  static place(input: PlaceReservationInput, now: Date): StockReservation {
    if (!OPAQUE.test(input.holder.type) || !OPAQUE.test(input.holder.id)) {
      throw new InvalidReservationHolderError();
    }
    const ref = itemRef(input.itemRef);
    const { quantity } = input;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > STOCK_QUANTITY_MAX) {
      throw new InvalidStockQuantityError(ref, quantity);
    }
    if (input.expiresAt !== null && input.expiresAt.getTime() <= now.getTime()) {
      throw new ReservationExpiryInPastError(ref);
    }
    return new StockReservation(
      {
        id: input.id,
        holder: input.holder,
        locationId: input.locationId,
        itemRef: ref,
        lotRef: input.lotRef ?? NO_LOT,
        quantity,
        expiresAt: input.expiresAt,
        placedAt: now,
      },
      "live",
      null,
    );
  }

  static rehydrate(snapshot: StockReservationSnapshot): StockReservation {
    const { state, endedAt, ...rest } = snapshot;
    return new StockReservation(rest, state, endedAt);
  }

  get id(): string {
    return this.snapshot.id;
  }
  get holder(): StockReservationHolder {
    return this.snapshot.holder;
  }
  get locationId(): string {
    return this.snapshot.locationId;
  }
  get itemRef(): string {
    return this.snapshot.itemRef;
  }
  get lotRef(): string {
    return this.snapshot.lotRef;
  }
  get quantity(): number {
    return this.snapshot.quantity;
  }
  get state(): ReservationState {
    return this.currentState;
  }

  /** Échue : son échéance est atteinte. Une réservation sans échéance ne l'est jamais. */
  isDue(now: Date): boolean {
    const { expiresAt } = this.snapshot;
    return expiresAt !== null && expiresAt.getTime() <= now.getTime();
  }

  /** La pièce part : la commande est expédiée, le transfert part. */
  consume(now: Date): void {
    this.end("consumed", now);
  }

  /** Le détenteur n'en veut plus : panier abandonné, transfert annulé. */
  release(now: Date): void {
    this.end("released", now);
  }

  /** @throws {ReservationNotDueError} l'échéance n'est pas atteinte. */
  expire(now: Date): void {
    if (!this.isDue(now)) {
      throw new ReservationNotDueError(this.itemRef);
    }
    this.end("expired", now);
  }

  toPersistence(): StockReservationSnapshot {
    return { ...this.snapshot, state: this.currentState, endedAt: this.endedAtValue };
  }

  /** @throws {ReservationNotLiveError} la réservation est déjà terminée. */
  private end(state: Exclude<ReservationState, "live">, now: Date): void {
    if (this.currentState !== "live") {
      throw new ReservationNotLiveError(
        this.itemRef,
        describeHolder(this.holder),
        this.currentState,
      );
    }
    this.currentState = state;
    this.endedAtValue = now;
  }
}
