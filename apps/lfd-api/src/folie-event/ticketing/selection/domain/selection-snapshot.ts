import type { Registrant, RegistrationLanguage } from "../../registration/domain/registrant.js";
import type { AcceptedTerms } from "../../terms/domain/accepted-terms.js";
import type { BillingDetailsState } from "./billing-details.js";
import type { PromoUse } from "./promo-use.js";
import type { PricedSeats, SeatHold } from "./seat-hold.js";
import { InvalidSelectionError } from "./selection-errors.js";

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
  /** L'échéance du paiement, posée par « payer » ; `null` : jamais payée. */
  readonly payingUntil: Date | null;
  readonly holds: readonly SeatHold[];
  /** Le code posé sur la sélection ; `null` : aucun. */
  readonly promo: PromoUse | null;
  /** L'adresse de facturation, exigée avant de payer une place payante ; `null` : pas donnée. */
  readonly billing: BillingDetailsState | null;
  /** Les conditions acceptées, exigées avant de payer une place payante ; `null` : la case n'est pas cochée. */
  readonly terms: AcceptedTerms | null;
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
 * L'état d'une sélection neuve : ouverte, sans garde ni code, son échéance
 * posée une fois pour toutes.
 *
 * @throws {InvalidSelectionError} une durée de garde hors bornes.
 */
export function openedSnapshot(input: OpenSelectionInput): SelectionSnapshot {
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
  return {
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
    payingUntil: null,
    holds: [],
    promo: null,
    billing: null,
    terms: null,
  };
}
