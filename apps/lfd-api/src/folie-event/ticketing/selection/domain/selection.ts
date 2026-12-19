import type { Registrant, RegistrationLanguage } from "../../registration/domain/registrant.js";
import { isLive, type PricedSeats, type SeatHold } from "./seat-hold.js";
import {
  InvalidSelectionError,
  SelectionAddressCapReached,
  SelectionClosedError,
  SelectionExpiredError,
  SelectionOtherEventError,
} from "./selection-errors.js";

/** Où en est une sélection. Des valeurs écrites : elles gardent leur nom. */
export type SelectionState = "open" | "paying" | "paid" | "expired";
/** Le sort d'un paiement tardif sans place, recopié de l'événement. */
export type SelectionLatePaymentPolicy = "refund" | "overbook";

const MINUTE_MS = 60_000;
/** Les bornes du réglage de l'événement (`plan-e4.md`, § 5.1), retenues ici aussi. */
const MIN_HOLD_MINUTES = 5;
const MAX_HOLD_MINUTES = 30;

export interface SelectionSnapshot {
  readonly id: string;
  /** L'empreinte du secret qui l'ouvre ; le secret n'est gardé nulle part. */
  readonly secretHash: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly email: string;
  readonly name: string;
  readonly language: RegistrationLanguage;
  /** L'empreinte de l'IP cliente, pour compter les sélections d'une connexion. */
  readonly clientIpHash: string;
  readonly state: SelectionState;
  readonly latePaymentPolicy: SelectionLatePaymentPolicy;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly expiredAt: Date | null;
  readonly holds: readonly SeatHold[];
}

export interface OpenSelectionInput {
  readonly id: string;
  readonly secretHash: string;
  readonly buyer: Registrant;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly clientIpHash: string;
  /** La durée de garde de l'événement, au moment d'ouvrir. */
  readonly holdMinutes: number;
  readonly latePaymentPolicy: SelectionLatePaymentPolicy;
  readonly at: Date;
}

export interface HoldInput {
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  /** Les places à garder, déjà prises dans la jauge, à leur prix. */
  readonly priced: readonly PricedSeats[];
  /** Par tarif, le maximum de places par adresse. */
  readonly maxPerAddress: ReadonlyMap<string, number>;
  /**
   * Par tarif, ce que l'adresse tient à cette séance HORS de cette sélection :
   * ses billets valides ou entrés, et les gardes de ses autres sélections.
   */
  readonly heldElsewhere: ReadonlyMap<string, number>;
  readonly at: Date;
  readonly nextId: () => string;
}

/**
 * **Une sélection** (`plan-e4.md`, § 5.2) : un acheteur, une société, un
 * événement, et des places gardées à un prix figé. Elle porte une **échéance
 * unique**, posée à l'ouverture et jamais repoussée : ajouter des places ne
 * rallonge pas le temps. La politique du paiement tardif est figée de même :
 * changer le réglage de l'événement ne touche pas une sélection ouverte.
 *
 * `open → paying → paid`, `open → expired`, `paying → expired`. Une sélection
 * échue ne tient plus aucune place : `expire` rend toutes ses gardes.
 */
export class Selection {
  private constructor(private state: SelectionSnapshot) {}

  /** @throws {InvalidSelectionError} une durée de garde hors bornes. */
  static open(input: OpenSelectionInput): Selection {
    const { holdMinutes, at, buyer } = input;
    if (
      !Number.isInteger(holdMinutes) ||
      holdMinutes < MIN_HOLD_MINUTES ||
      holdMinutes > MAX_HOLD_MINUTES
    ) {
      throw new InvalidSelectionError(
        `Une sélection se garde de ${String(MIN_HOLD_MINUTES)} à ${String(MAX_HOLD_MINUTES)} minutes : corrigez la durée de garde de l'événement.`,
      );
    }
    return new Selection({
      id: input.id,
      secretHash: input.secretHash,
      legalEntityId: input.legalEntityId,
      eventId: input.eventId,
      email: buyer.email,
      name: buyer.name,
      language: buyer.language,
      clientIpHash: input.clientIpHash,
      state: "open",
      latePaymentPolicy: input.latePaymentPolicy,
      createdAt: at,
      expiresAt: new Date(at.getTime() + holdMinutes * MINUTE_MS),
      expiredAt: null,
      holds: [],
    });
  }

  static restore(snapshot: SelectionSnapshot): Selection {
    return new Selection(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  /** L'échéance est-elle passée, la sélection encore ouverte ? Le balayage la rendra. */
  isDueAt(at: Date): boolean {
    return this.state.state === "open" && at.getTime() >= this.state.expiresAt.getTime();
  }

  /** Les gardes qui tiennent encore des places. */
  get liveHolds(): readonly SeatHold[] {
    return this.state.holds.filter(isLive);
  }

  /** Le total des places tenues, en centimes TTC, sur les prix figés. */
  get totalCents(): number {
    return this.liveHolds.reduce((sum, hold) => sum + hold.count * hold.unitPriceCents, 0);
  }

  /**
   * Garde des places déjà prises dans la jauge. Le plafond par adresse se juge
   * sur TOUTE la sélection : ce qu'elle tient déjà à la séance, plus ce que
   * l'adresse tient ailleurs, plus ce qui est demandé.
   *
   * @returns les gardes neuves.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} la sélection n'est plus ouverte.
   * @throws {SelectionOtherEventError} une séance d'un autre événement ou d'une autre société.
   * @throws {SelectionAddressCapReached} le plafond de l'adresse est dépassé (signal).
   */
  hold(input: HoldInput): readonly SeatHold[] {
    this.assertOpenAt(input.at);
    if (input.legalEntityId !== this.state.legalEntityId || input.eventId !== this.state.eventId) {
      throw new SelectionOtherEventError();
    }
    if (input.priced.some(({ count }) => !Number.isInteger(count) || count < 1)) {
      throw new InvalidSelectionError("Une garde porte au moins une place.");
    }
    if (this.exceedsAddressCap(input)) {
      throw new SelectionAddressCapReached();
    }
    const fresh = input.priced.map((seats): SeatHold => ({
      id: input.nextId(),
      sessionId: input.sessionId,
      ...seats,
      state: "held",
      heldAt: input.at,
      releasedAt: null,
    }));
    this.state = { ...this.state, holds: [...this.state.holds, ...fresh] };
    return fresh;
  }

  /**
   * Rend une garde, à la demande de l'acheteur.
   *
   * @returns la garde rendue ; `null` : elle l'était déjà, rien à rendre.
   * @throws {SelectionClosedError} la sélection n'est plus ouverte.
   * @throws {InvalidSelectionError} la garde n'est pas de cette sélection.
   */
  release(holdId: string, at: Date): SeatHold | null {
    const hold = this.state.holds.find(({ id }) => id === holdId);
    if (hold === undefined) {
      throw new InvalidSelectionError(
        "Cette ligne n'est pas dans la sélection : rechargez la page.",
      );
    }
    if (hold.state === "released") {
      return null;
    }
    if (this.state.state !== "open" || hold.state !== "held") {
      throw new SelectionClosedError();
    }
    const released = { ...hold, state: "released" as const, releasedAt: at };
    this.replaceHolds(new Map([[holdId, released]]));
    return released;
  }

  /**
   * L'échéance : la sélection passe `expired` et rend toutes ses gardes
   * `held`. Une sélection en cours de paiement n'échoit pas ici : sa garde
   * tient jusqu'à l'échéance de son paiement (`plan-e4.md`, § 5.2, E4.4).
   *
   * @returns les gardes rendues ; `null` : pas encore échue, ou plus ouverte.
   */
  expire(at: Date): readonly SeatHold[] | null {
    if (!this.isDueAt(at)) {
      return null;
    }
    const released = this.state.holds
      .filter(({ state }) => state === "held")
      .map((hold) => ({ ...hold, state: "released" as const, releasedAt: at }));
    this.replaceHolds(new Map(released.map((hold) => [hold.id, hold])));
    this.state = { ...this.state, state: "expired", expiredAt: at };
    return released;
  }

  /**
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} la sélection n'est plus ouverte.
   */
  assertOpenAt(at: Date): void {
    if (this.state.state === "expired" || this.isDueAt(at)) {
      throw new SelectionExpiredError();
    }
    if (this.state.state !== "open") {
      throw new SelectionClosedError();
    }
  }

  snapshot(): SelectionSnapshot {
    return this.state;
  }

  private exceedsAddressCap({ sessionId, priced, maxPerAddress, heldElsewhere }: HoldInput) {
    const wanted = new Map<string, number>();
    const add = (ticketTypeId: string, count: number) =>
      wanted.set(ticketTypeId, (wanted.get(ticketTypeId) ?? 0) + count);
    for (const hold of this.liveHolds) {
      if (hold.sessionId === sessionId) add(hold.ticketTypeId, hold.count);
    }
    for (const seats of priced) add(seats.ticketTypeId, seats.count);
    return [...wanted.entries()].some(([ticketTypeId, count]) => {
      const cap = maxPerAddress.get(ticketTypeId);
      return cap !== undefined && count + (heldElsewhere.get(ticketTypeId) ?? 0) > cap;
    });
  }

  private replaceHolds(changed: ReadonlyMap<string, SeatHold>): void {
    const holds = this.state.holds.map((hold) => changed.get(hold.id) ?? hold);
    this.state = { ...this.state, holds };
  }
}
