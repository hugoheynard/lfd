/** Où en est une garde. Des valeurs écrites : elles gardent leur nom. */
export type SeatHoldState = "held" | "paying" | "converted" | "released";

/**
 * **Des places gardées** à une séance et à un tarif, au même prix
 * (`plan-e4.md`, § 5.2). Elles sont DANS la jauge tant qu'elles ne sont pas
 * rendues : rien d'autre ne compte les places.
 */
export interface SeatHold {
  readonly id: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly count: number;
  /** Toutes taxes comprises, figé au moment de garder. */
  readonly unitPriceCents: number;
  /** Le taux résolu au moment de garder (`5.5`) ; `null` : un tarif gratuit sans taux. */
  readonly vatRatePercent: number | null;
  /** `base`, `step:<id>` ou `manual:<id>` : la règle qui a donné le prix. */
  readonly priceRule: string;
  /** Le plancher du tarif, figé avec le prix : une remise ne descend pas sous lui. */
  readonly floorCents: number | null;
  /** L'annonce que la garde tient (`plan-e6.md`, § 6.3) ; `null` ou absent : une place à nous. */
  readonly resaleListingId?: string | null;
  readonly state: SeatHoldState;
  readonly heldAt: Date;
  /** Posée si et seulement si la garde est rendue. */
  readonly releasedAt: Date | null;
}

/** Des places consécutives à un même prix, telles que l'échelle les a lues. */
export interface PricedSeats {
  readonly ticketTypeId: string;
  readonly count: number;
  readonly unitPriceCents: number;
  readonly vatRatePercent: number | null;
  readonly priceRule: string;
  readonly floorCents: number | null;
  /** Voir {@link SeatHold.resaleListingId}. */
  readonly resaleListingId?: string | null;
}

/** Une place prise à une annonce de revente, et non dans nos places. */
export function isResale(seats: Pick<PricedSeats, "resaleListingId">): boolean {
  return (seats.resaleListingId ?? null) !== null;
}

/** Une garde qui tient encore ses places : gardée, ou en cours de paiement. */
export function isLive(hold: SeatHold): boolean {
  return hold.state === "held" || hold.state === "paying";
}
