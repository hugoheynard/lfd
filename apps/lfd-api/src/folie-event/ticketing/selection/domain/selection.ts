import type { PromoUseTerms } from "../../promo/domain/promo-code.js";
import { openedTicketTypeIds, promoUseOf, totalCentsOf } from "./promo-use.js";
import { isLive, type SeatHold } from "./seat-hold.js";
import type { AcceptedTerms } from "../../terms/domain/accepted-terms.js";
import { TermsNotAcceptedError } from "../../terms/domain/terms-errors.js";
import type { BillingDetails } from "./billing-details.js";
import { assertHoldableSeats } from "./holdable-seats.js";
import { exceedsAddressCap } from "./selection-address-cap.js";
import {
  abandonPayment,
  convertHolds,
  expireHolds,
  reopenHolds,
  startPaying,
} from "./selection-payment.js";
import {
  openedSnapshot,
  type HoldInput,
  type OpenSelectionInput,
  type SelectionSnapshot,
} from "./selection-snapshot.js";
import {
  BillingDetailsRequiredError,
  EmptySelectionError,
  InvalidSelectionError,
  SelectionAddressCapReached,
  SelectionClosedError,
  SelectionExpiredError,
  SelectionOtherEventError,
} from "./selection-errors.js";

export type {
  HoldInput,
  OpenSelectionInput,
  SelectionLatePaymentPolicy,
  SelectionSnapshot,
  SelectionState,
} from "./selection-snapshot.js";

/**
 * **Une sélection** (`plan-e4.md`, § 5.2) : un acheteur, une société, un
 * événement, et des places gardées à un prix figé. Elle porte une **échéance
 * unique**, posée à l'ouverture et jamais repoussée : ajouter des places ne
 * rallonge pas le temps. La politique du paiement tardif est figée de même :
 * changer le réglage de l'événement ne touche pas une sélection ouverte.
 *
 * `open → paying → paid`, `open → expired`, `paying → expired`, `paying → open`
 * (le paiement n'a pas pu être préparé). Une sélection
 * échue ne tient plus aucune place : `expire` rend toutes ses gardes.
 */
export class Selection {
  private constructor(private state: SelectionSnapshot) {}

  /** @throws {InvalidSelectionError} une durée de garde hors bornes. */
  static open(input: OpenSelectionInput): Selection {
    return new Selection(openedSnapshot(input));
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

  /** Le paiement est engagé, et son échéance passée : le balayage annule l'intention. */
  isPaymentDueAt(at: Date): boolean {
    const until = this.state.payingUntil;
    return this.state.state === "paying" && until !== null && at.getTime() >= until.getTime();
  }

  /** Les gardes qui tiennent encore des places. */
  get liveHolds(): readonly SeatHold[] {
    return this.state.holds.filter(isLive);
  }

  /** Le total des places tenues, en centimes TTC, sur les prix figés, remise du code comprise. */
  get totalCents(): number {
    return totalCentsOf(this.state.holds, this.state.promo);
  }

  /** Les tarifs cachés qu'un code posé ouvre à cette sélection (`plan-e4.md`, § 5.6). */
  get openedTicketTypeIds(): ReadonlySet<string> {
    return openedTicketTypeIds(this.state.promo);
  }

  /**
   * Pose un code, sélection ouverte. L'utilisation se compte en base à
   * l'enregistrement, comme une place (`SelectionRepository.save`).
   *
   * @returns `false` : ce code y est déjà, rien ne change.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} la sélection n'est plus ouverte.
   * @throws {PromoAlreadyAppliedError} un autre code y est déjà.
   * @throws {PromoCodeMakesSelectionFreeError} il rendrait gratuite une place payante gardée.
   */
  applyPromo(terms: PromoUseTerms, id: string, at: Date): boolean {
    this.assertOpenAt(at);
    const promo = promoUseOf(this.state, terms, id, at);
    if (promo !== null) {
      this.state = { ...this.state, promo };
    }
    return promo !== null;
  }

  /**
   * L'acheteur corrige son nom ou sa langue en renvoyant sa demande : la
   * commande et la facture porteront les derniers donnés. Son adresse e-mail,
   * elle, ne change pas : une sélection par adresse.
   *
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est engagé ou terminé.
   */
  rename({ name, language }: Pick<SelectionSnapshot, "name" | "language">, at: Date): void {
    this.assertOpenAt(at);
    this.state = { ...this.state, name, language };
  }

  /**
   * L'acheteur donne son adresse de facturation (`plan-e5.md`, § 12.5),
   * sélection ouverte ; une adresse redonnée remplace la précédente.
   *
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est engagé ou terminé.
   */
  giveBilling(billing: BillingDetails, at: Date): void {
    this.assertOpenAt(at);
    this.state = { ...this.state, billing: billing.state };
  }

  /**
   * L'acheteur a coché la case. Recochée, elle remplace : la dernière version lue fait foi.
   *
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est engagé ou terminé.
   */
  acceptTerms(terms: AcceptedTerms, at: Date): void {
    this.assertOpenAt(at);
    this.state = { ...this.state, terms };
  }

  /**
   * Un paiement tardif a repris ses places : l'utilisation rendue est reprise
   * avec elles (`plan-e4.md`, § 5.6), même au-delà du maximum du code.
   *
   * @returns `false` : aucune utilisation rendue à reprendre.
   */
  retakePromo(): boolean {
    const { promo } = this.state;
    if (promo?.state !== "released") {
      return false;
    }
    this.state = { ...this.state, promo: { ...promo, state: "converted", releasedAt: null } };
    return true;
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
    assertHoldableSeats(input.priced, this.state.promo);
    if (exceedsAddressCap(this.liveHolds, input)) {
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
    this.replaceHolds([released]);
    return released;
  }

  /**
   * L'échéance : la sélection passe `expired` et rend toutes ses gardes
   * `held`, et l'utilisation de son code. Une sélection en cours de paiement n'échoit pas ici : sa garde
   * tient jusqu'à l'échéance de son paiement (`plan-e4.md`, § 5.2, E4.4).
   *
   * @returns les gardes rendues ; `null` : pas encore échue, ou plus ouverte.
   */
  expire(at: Date): readonly SeatHold[] | null {
    if (!this.isDueAt(at)) {
      return null;
    }
    const { next, moved } = expireHolds(this.state, at);
    this.state = next;
    return moved;
  }

  /**
   * **Payer** (`plan-e4.md`, § 5.3 et § 13, point 1) : permis avant
   * l'échéance seulement, et une seule fois. Les gardes passent `paying`.
   *
   * @returns les gardes engagées dans le paiement.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est déjà engagé, ou terminé.
   * @throws {EmptySelectionError} aucune place gardée.
   * @throws {BillingDetailsRequiredError} une place payante, sans adresse de facturation.
   * @throws {TermsNotAcceptedError} une place payante, sans la case des conditions.
   */
  startPaying(at: Date): readonly SeatHold[] {
    this.assertOpenAt(at);
    if (this.liveHolds.length === 0) {
      throw new EmptySelectionError();
    }
    if (this.totalCents > 0 && this.state.billing === null) {
      throw new BillingDetailsRequiredError();
    }
    if (this.totalCents > 0 && this.state.terms === null) {
      throw new TermsNotAcceptedError();
    }
    const { next, moved } = startPaying(this.state);
    this.state = next;
    return moved;
  }

  /**
   * L'encaissement : les gardes en cours de paiement deviennent des billets.
   *
   * @returns les gardes converties ; `null` : la sélection n'est pas en cours de paiement.
   */
  convert(): readonly SeatHold[] | null {
    if (this.state.state !== "paying") {
      return null;
    }
    const { next, moved } = convertHolds(this.state);
    this.state = next;
    return moved;
  }

  /**
   * L'intention est annulée chez le prestataire : les gardes en cours de
   * paiement rendent leurs places, la sélection échoit.
   *
   * @returns les gardes rendues ; `null` : la sélection n'est pas en cours de paiement.
   */
  abandonPayment(at: Date): readonly SeatHold[] | null {
    if (this.state.state !== "paying") {
      return null;
    }
    const { next, moved } = abandonPayment(this.state, at);
    this.state = next;
    return moved;
  }

  /**
   * `payment` a refusé de préparer l'intention : rien n'est engagé, la sélection rouvre.
   *
   * @returns les gardes rouvertes ; `null` : la sélection n'est pas en cours de paiement.
   */
  reopenPayment(): readonly SeatHold[] | null {
    if (this.state.state !== "paying") {
      return null;
    }
    const { next, moved } = reopenHolds(this.state);
    this.state = next;
    return moved;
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

  private replaceHolds(changed: readonly SeatHold[]): void {
    const holds = this.state.holds.map((hold) => changed.find(({ id }) => id === hold.id) ?? hold);
    this.state = { ...this.state, holds };
  }
}
