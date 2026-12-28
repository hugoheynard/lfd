import type { AcceptedTerms } from "../../terms/domain/accepted-terms.js";
import {
  InvalidPurchaseError,
  NoCardAccountForEventError,
  NothingToRefundError,
  ResoldTicketsRemainError,
  ValidTicketsRemainError,
  PurchaseWithoutPriceError,
} from "./purchase-errors.js";

/** Les billets d'une commande payée, au moment de la dire remboursée à la main. */
export interface PurchaseTicketTally {
  /** Annulés, leur argent encore encaissé. */
  readonly cancelled: number;
  readonly valid: number;
  /** Revendus, leur vendeur pas encore remboursé par la revente ; absent : aucun. */
  readonly resold?: number;
}

/**
 * Où en est une commande. Des valeurs écrites : elles gardent leur nom.
 * `paid_unfulfilled` : payée, sans place à donner ; `refunded_by_hand` :
 * l'équipe l'a remboursée dans le tableau de bord du prestataire ; `refunded` :
 * tout l'encaissé est rendu par `payment` (`plan-e5.md`, § 6.1).
 *
 */
export type PurchaseState = "open" | "paid" | "paid_unfulfilled" | "refunded_by_hand" | "refunded";

/**
 * Ce que l'encaissement a pu donner : des billets dans la jauge, des billets
 * au-delà de la jauge (la politique `overbook`), ou rien.
 */
export type PurchaseFulfilment = "fulfilled" | "overbooked" | "unfulfilled";

export interface PurchaseSnapshot {
  readonly id: string;
  readonly selectionId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly email: string;
  readonly name: string;
  /** Toutes taxes comprises, figé à la naissance sur les prix des gardes. */
  readonly totalCents: number;
  /** Le compte qui encaisse, recopié de l'événement. */
  readonly cardAccount: string;
  /** Le paiement rattaché chez `payment` ; `null` : pas encore. */
  readonly cardPaymentId: string | null;
  readonly state: PurchaseState;
  readonly overbooked: boolean;
  readonly createdAt: Date;
  readonly paidAt: Date | null;
  readonly refundedByHandBy: string | null;
  readonly refundedByHandAt: Date | null;
  /** Ce que l'acheteur a accepté avant de payer ; `null` : une commande d'avant la case. */
  readonly terms: AcceptedTerms | null;
}

/** La sélection telle que la commande la recopie. */
export interface PurchasedSelection {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly email: string;
  readonly name: string;
  readonly terms: AcceptedTerms | null;
}

export interface OpenPurchaseInput {
  readonly id: string;
  readonly selection: PurchasedSelection;
  readonly totalCents: number;
  /** Le compte que l'événement a choisi ; `null` : aucun. */
  readonly cardAccount: string | null;
  readonly at: Date;
}

/**
 * **Une commande Folie Event** (`plan-e4.md`, § 5.3) — le sujet
 * `folie_event_order` que `payment` encaisse. Elle naît d'une sélection au
 * moment de payer, avec son total et son compte, et n'a qu'un paiement.
 *
 * `open → paid | paid_unfulfilled → refunded_by_hand | refunded`. Payée une
 * fois : un encaissement rejoué ne change rien. Remboursée à la main seulement
 * quand il y a quelque chose à rendre (§ 13, point 5) ; `refunded` quand
 * `payment` a rendu tout l'encaissé (`plan-e5.md`, § 6.1).
 */
export class Purchase {
  private constructor(private state: PurchaseSnapshot) {}

  /**
   * @throws {PurchaseWithoutPriceError} rien à payer : la sélection est gratuite.
   * @throws {NoCardAccountForEventError} l'événement n'a pas de compte qui encaisse.
   */
  static open({ id, selection, totalCents, cardAccount, at }: OpenPurchaseInput): Purchase {
    if (!Number.isSafeInteger(totalCents) || totalCents < 0) {
      throw new InvalidPurchaseError("Le total d'une commande est un nombre entier de centimes.");
    }
    if (totalCents === 0) {
      throw new PurchaseWithoutPriceError();
    }
    if (cardAccount === null) {
      throw new NoCardAccountForEventError();
    }
    return new Purchase({
      id,
      selectionId: selection.id,
      legalEntityId: selection.legalEntityId,
      eventId: selection.eventId,
      email: selection.email,
      name: selection.name,
      totalCents,
      cardAccount,
      cardPaymentId: null,
      state: "open",
      overbooked: false,
      createdAt: at,
      paidAt: null,
      refundedByHandBy: null,
      refundedByHandAt: null,
      terms: selection.terms,
    });
  }

  static restore(snapshot: PurchaseSnapshot): Purchase {
    return new Purchase(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  /** Encaissée, avec ou sans billets : un encaissement rejoué ne refait rien. */
  get isSettled(): boolean {
    return this.state.state !== "open";
  }

  /**
   * Rattache le paiement préparé chez `payment`.
   *
   * @returns `false` : un paiement y est déjà rattaché, rien ne change.
   */
  attachPayment(cardPaymentId: string): boolean {
    if (this.state.cardPaymentId !== null) {
      return false;
    }
    this.state = { ...this.state, cardPaymentId };
    return true;
  }

  /**
   * « Payer » reprend après un paiement que `payment` a refusé de préparer :
   * la sélection a pu changer, la commande en reprend le total, les conditions acceptées et le
   * compte de l'événement. Seulement tant qu'aucun paiement n'y est rattaché.
   *
   * @returns `false` : un paiement est rattaché ou la commande est encaissée, rien ne change.
   * @throws {PurchaseWithoutPriceError} rien à payer : la sélection est gratuite.
   * @throws {NoCardAccountForEventError} l'événement n'a plus de compte qui encaisse.
   */
  reprice(totalCents: number, cardAccount: string | null, terms: AcceptedTerms | null): boolean {
    if (this.state.cardPaymentId !== null || this.isSettled) {
      return false;
    }
    const fresh = Purchase.open({
      id: this.state.id,
      selection: { ...this.state, id: this.state.selectionId, terms },
      totalCents,
      cardAccount,
      at: this.state.createdAt,
    }).snapshot();
    const { totalCents: total, cardAccount: account } = fresh;
    this.state = { ...this.state, totalCents: total, cardAccount: account, terms };
    return true;
  }

  /**
   * L'encaissement est arrivé : la commande passe payée à cet instant, une
   * fois. Sans place à donner, elle est « à rembourser ».
   *
   * @returns `false` : déjà encaissée, rien ne change.
   */
  settle(at: Date, fulfilment: PurchaseFulfilment): boolean {
    if (this.isSettled) {
      return false;
    }
    this.state = {
      ...this.state,
      state: fulfilment === "unfulfilled" ? "paid_unfulfilled" : "paid",
      overbooked: fulfilment === "overbooked",
      paidAt: at,
    };
    return true;
  }

  /**
   * L'équipe a remboursé dans le tableau de bord du prestataire (`plan-e4.md`,
   * § 13, point 5) : aucun rapprochement automatique avant E5.
   *
   * La commande entière sort alors de « À rembourser » et de l'annulation
   * payante : tant qu'un de ses billets reste valide, on garderait son argent
   * le jour où la soirée s'annule.
   *
   * @param tickets les billets de la commande : annulés l'argent gardé, et encore valides.
   * @returns `false` : déjà remboursée, rien ne change.
   * @throws {NothingToRefundError} rien n'est à rendre.
   * @throws {ValidTicketsRemainError} un billet payé est encore valide.
   * @throws {ResoldTicketsRemainError} un vendeur attend encore l'argent d'un billet
   *   revendu, et un autre billet est dû : dire tout rendu ferait oublier l'un des deux.
   */
  refundByHand(staffUserId: string, at: Date, tickets: PurchaseTicketTally): boolean {
    if (this.state.state === "refunded_by_hand") {
      return false;
    }
    const { resold = 0 } = tickets;
    const due =
      this.state.state === "paid_unfulfilled" ||
      (this.state.state === "paid" && tickets.cancelled + resold > 0);
    if (!due) {
      throw new NothingToRefundError();
    }
    if (tickets.valid > 0) {
      throw new ValidTicketsRemainError(tickets.valid);
    }
    if (resold > 0 && resold + tickets.cancelled > 1) {
      throw new ResoldTicketsRemainError(resold);
    }
    this.state = {
      ...this.state,
      state: "refunded_by_hand",
      refundedByHandBy: staffUserId,
      refundedByHandAt: at,
    };
    return true;
  }

  /**
   * `payment` a rendu tout l'encaissé : la commande est remboursée. Une
   * commande remboursée à la main le reste — c'est l'équipe qui l'a dit, et
   * la projection de `payment` garde l'argent rendu.
   *
   * @returns `false` : rien ne change (pas encore payée, déjà remboursée).
   */
  markRefunded(): boolean {
    if (this.state.state !== "paid" && this.state.state !== "paid_unfulfilled") {
      return false;
    }
    this.state = { ...this.state, state: "refunded" };
    return true;
  }

  snapshot(): PurchaseSnapshot {
    return this.state;
  }
}
