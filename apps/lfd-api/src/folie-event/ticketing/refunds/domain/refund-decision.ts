import type { PurchaseState } from "../../purchase/domain/purchase.js";
import { TicketAlreadyUsedError } from "../../tickets/domain/ticket-errors.js";
import type { TicketCancellationReason, TicketState } from "../../tickets/domain/ticket.js";
import {
  InvalidRefundDecisionError,
  PurchaseNotRefundableError,
  RefundTicketNotInPurchaseError,
  RescheduledTicketNotRefundableError,
  ResoldTicketNotRefundableError,
  TicketAlreadyRefundedError,
  TransferredTicketNotRefundableError,
} from "./refund-errors.js";
import { refundBlockOf, standingTicketsOf } from "./refund-blocks.js";

/**
 * Pourquoi l'équipe rend l'argent (`plan-e5.md`, § 6.1). Des valeurs écrites :
 * elles gardent leur nom. `team_gesture`, `paid_unfulfilled` et
 * `buyer_request` (la demande de l'acheteur, validée par l'équipe) et
 * `event_cancelled` (l'exécuteur d'une soirée annulée) et `rescheduled_refund`
 * (la demande faite après un report, validée par l'équipe) naissent ici, et
 * `resold` : la vente du billet à quelqu'un d'autre décide seule (`plan-e6.md`, § 6.5).
 */
export type RefundReason =
  | "team_gesture"
  | "event_cancelled"
  | "rescheduled_refund"
  | "paid_unfulfilled"
  | "buyer_request"
  | "resold";

/**
 * Ce qui fait rendre des billets choisis : l'équipe d'elle-même, la demande de
 * l'acheteur, ou sa demande après un report.
 */
export type TicketRefundReason = "team_gesture" | "buyer_request" | "rescheduled_refund";

/** Des billets de la commande, ou la commande entière. */
export type RefundScope = "tickets" | "whole_purchase";

/** Un billet rendu : son prix payé (remise comprise) et son taux, recopiés du billet. */
export interface RefundDecisionLine {
  readonly ticketId: string;
  readonly amountCents: number;
  readonly vatRatePercent: number | null;
}

export interface RefundDecisionSnapshot {
  readonly id: string;
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly reason: RefundReason;
  readonly scope: RefundScope;
  /** `null` : personne, la revente du billet (`resold`). */
  readonly decidedBy: string | null;
  readonly decidedAt: Date;
  readonly eventCancellationId: string | null;
  /** L'annonce vendue que cette décision rembourse ; `null` hors revente. */
  readonly resaleListingId: string | null;
  readonly paymentRequestIds: readonly string[];
  readonly lines: readonly RefundDecisionLine[];
}

/** Un billet de la commande, tel que la décision le juge. */
export interface PurchasedTicket {
  readonly id: string;
  readonly state: TicketState;
  readonly cancellationReason: TicketCancellationReason | null;
  readonly priceCents: number;
  readonly vatRatePercent: number | null;
  /** Une décision l'a déjà rendu (`refund_decision_line_ticket_key`). */
  readonly refunded: boolean;
}

/** La commande telle que la décision la lit, sous son verrou. */
export interface RefundedPurchase {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly state: PurchaseState;
  /** Une décision précédente l'a déjà rendue en entier. */
  readonly wholeRefunded: boolean;
}

export interface TeamRefundInput {
  readonly id: string;
  readonly purchase: RefundedPurchase;
  /** TOUS les billets de la commande, payés par elle. */
  readonly tickets: readonly PurchasedTicket[];
  /** Les billets que l'équipe rend ; vide pour une commande payée sans billets. */
  readonly ticketIds: readonly string[];
  readonly decidedBy: string;
  readonly at: Date;
  /** Des billets choisis ; `team_gesture` par défaut. */
  readonly reason?: TicketRefundReason;
}

/** Une commande que l'exécuteur d'une soirée annulée rembourse (`plan-e5.md`, § 6.4). */
export interface CancellationRefundInput {
  readonly id: string;
  readonly purchase: RefundedPurchase;
  /** TOUS les billets de la commande, payés par elle. */
  readonly tickets: readonly PurchasedTicket[];
  /** La décision d'annulation de la soirée. */
  readonly eventCancellationId: string;
  /** Qui a validé l'annulation : l'exécuteur décide en son nom. */
  readonly decidedBy: string;
  readonly at: Date;
}

/** Le billet revendu d'une commande, et ce qui est dû à son vendeur (`plan-e6.md`, § 6.5). */
export interface ResaleRefundInput {
  readonly id: string;
  readonly purchase: RefundedPurchase;
  readonly ticket: PurchasedTicket;
  readonly resaleListingId: string;
  /** Le montant figé à la vente, jamais le prix du billet. */
  readonly dueCents: number;
  readonly at: Date;
}

/**
 * **Une décision de remboursement** (`plan-e5.md`, § 6.1) — ce que l'équipe
 * décide de rendre sur une commande, écrit avant que `payment` rende l'argent.
 * Une pièce : écrite une fois, jamais modifiée.
 *
 * L'invariant est structurel : la portée `whole_purchase` n'est pas demandée,
 * elle se DÉDUIT — tous les billets payés de la commande sont visés, ou elle
 * n'en a aucun (payée sans place). Une commande dont on rend un billet sur
 * trois n'est donc jamais « annulée » pour `payment` (`isCancelled`).
 */
export class RefundDecision {
  private constructor(private state: RefundDecisionSnapshot) {}

  /**
   * L'équipe rembourse des billets d'une commande payée, ou une commande payée
   * sans billets (le reste entier).
   *
   * @throws {PurchaseNotRefundableError} la commande n'est pas payée, ou déjà remboursée
   *   (à la main, par `payment`, ou par une décision sur toute la commande).
   * @throws {RefundTicketNotInPurchaseError} un billet demandé n'est pas de la commande.
   * @throws {TicketAlreadyRefundedError} un billet demandé est déjà remboursé.
   * @throws {TicketAlreadyUsedError} un billet demandé est entré.
   */
  static decide(input: TeamRefundInput): RefundDecision {
    const state = input.purchase.state;
    if (input.purchase.wholeRefunded) {
      throw new PurchaseNotRefundableError(
        "Cette commande est déjà remboursée en entier par une décision précédente : rien ne repart. Suivez le remboursement en cours dans la liste « À rembourser » ou chez le prestataire.",
      );
    }
    if (state === "paid_unfulfilled") {
      return RefundDecision.unfulfilled(input);
    }
    refuseUnlessPaid(state);
    const lines = linesOf(input.tickets, input.ticketIds);
    const whole = standingTicketsOf(input.tickets).every((ticket) =>
      input.ticketIds.includes(ticket.id),
    );
    return new RefundDecision({
      ...headerOf(input),
      reason: input.reason ?? "team_gesture",
      scope: whole ? "whole_purchase" : "tickets",
      lines,
    });
  }

  /**
   * L'annulation d'une soirée rembourse une commande : TOUS ses billets qui se
   * rendent encore — valides, ou annulés l'argent gardé. Un billet entré reste
   * (question 4), un billet déjà rendu par une décision aussi : c'est ce que
   * `refund_decision_line_ticket_key` refuserait. `null` : rien ne se rend.
   *
   * @throws {PurchaseNotRefundableError} la commande n'est pas payée.
   */
  static forEventCancellation(input: CancellationRefundInput): RefundDecision | null {
    const refundable = input.tickets.filter((ticket) => refundBlockOf(ticket) === null);
    if (refundable.length === 0 || input.purchase.wholeRefunded) {
      return null;
    }
    const state = input.purchase.state;
    if (state === "paid_unfulfilled") {
      return null;
    }
    refuseUnlessPaid(state);
    const ticketIds = refundable.map(({ id }) => id);
    return new RefundDecision({
      ...headerOf(input),
      reason: "event_cancelled",
      scope:
        refundable.length === standingTicketsOf(input.tickets).length
          ? "whole_purchase"
          : "tickets",
      eventCancellationId: input.eventCancellationId,
      lines: linesOf(input.tickets, ticketIds),
    });
  }

  /**
   * Un billet revendu rembourse son vendeur du montant figé à la vente. Toujours
   * la portée `tickets` : revendu moins cher, tout n'a pas été rendu.
   *
   * @throws {PurchaseNotRefundableError} la commande n'est pas payée.
   * @throws {InvalidRefundDecisionError} un billet qui n'est pas revendu, ou un montant hors bornes.
   */
  static forResale(input: ResaleRefundInput): RefundDecision {
    const { id, purchase, ticket, dueCents, at } = input;
    if (purchase.state !== "paid") {
      throw new PurchaseNotRefundableError(
        "La commande du vendeur n'est plus payée : rien ne repart pour ce billet revendu.",
      );
    }
    if (
      refundBlockOf(ticket) !== "resold" ||
      !Number.isSafeInteger(dueCents) ||
      dueCents <= 0 ||
      dueCents > ticket.priceCents
    ) {
      throw new InvalidRefundDecisionError(
        `Le billet ${ticket.id} n'est pas un billet revendu à rembourser de ${String(dueCents)} c.`,
      );
    }
    return new RefundDecision({
      ...headerOf({ id, purchase, decidedBy: null, at }),
      reason: "resold",
      scope: "tickets",
      resaleListingId: input.resaleListingId,
      lines: [
        { ticketId: ticket.id, amountCents: dueCents, vatRatePercent: ticket.vatRatePercent },
      ],
    });
  }

  private static unfulfilled(input: TeamRefundInput): RefundDecision {
    if (input.ticketIds.length > 0 || input.tickets.length > 0) {
      throw new InvalidRefundDecisionError(
        "Une commande payée sans place n'a aucun billet : elle se rembourse entière.",
      );
    }
    return new RefundDecision({
      ...headerOf(input),
      reason: "paid_unfulfilled",
      scope: "whole_purchase",
      lines: [],
    });
  }

  get id(): string {
    return this.state.id;
  }

  /** Ce que les billets rendus ont payé ; `0` sans billet (le reste entier se rend). */
  get amountCents(): number {
    return this.state.lines.reduce((sum, line) => sum + line.amountCents, 0);
  }

  /** Sans billet : tout l'encaissé est dû, `payment` rend le reste. */
  get rendersRemainder(): boolean {
    return this.state.reason === "paid_unfulfilled";
  }

  /** Les billets rendus. */
  get ticketIds(): readonly string[] {
    return this.state.lines.map((line) => line.ticketId);
  }

  /**
   * Les demandes que `payment` vient de créer pour cette décision, avant de
   * l'écrire : une pièce ne se complète pas après coup.
   *
   * @throws {InvalidRefundDecisionError} déjà posées.
   */
  recordRequests(paymentRequestIds: readonly string[]): void {
    if (this.state.paymentRequestIds.length > 0) {
      throw new InvalidRefundDecisionError("Les demandes de cette décision sont déjà posées.");
    }
    this.state = { ...this.state, paymentRequestIds: [...paymentRequestIds] };
  }

  snapshot(): RefundDecisionSnapshot {
    return this.state;
  }
}

function headerOf({
  id,
  purchase,
  decidedBy,
  at,
}: Pick<TeamRefundInput, "id" | "purchase" | "at"> & { readonly decidedBy: string | null }) {
  return {
    id,
    purchaseId: purchase.id,
    legalEntityId: purchase.legalEntityId,
    eventId: purchase.eventId,
    decidedBy,
    decidedAt: at,
    eventCancellationId: null,
    resaleListingId: null,
    paymentRequestIds: [],
  };
}

/** @throws {PurchaseNotRefundableError} la commande n'est pas payée, ou déjà remboursée. */
function refuseUnlessPaid(state: Exclude<PurchaseState, "paid_unfulfilled">): void {
  if (state === "paid") {
    return;
  }
  const reasons: Readonly<Record<Exclude<PurchaseState, "paid" | "paid_unfulfilled">, string>> = {
    open: "Cette commande n'est pas payée : il n'y a rien à rembourser.",
    refunded_by_hand:
      "Cette commande est marquée remboursée à la main : l'argent est déjà rendu dans le tableau de bord du prestataire, rien ne repart.",
    refunded: "Cette commande est déjà remboursée en entier : rien ne repart.",
  };
  throw new PurchaseNotRefundableError(reasons[state]);
}

/** Une ligne par billet demandé, dans l'ordre des identifiants. */
function linesOf(
  tickets: readonly PurchasedTicket[],
  ticketIds: readonly string[],
): readonly RefundDecisionLine[] {
  if (ticketIds.length === 0) {
    throw new PurchaseNotRefundableError(
      "Choisissez au moins un billet à rembourser : une commande payée se rembourse billet par billet.",
    );
  }
  if (new Set(ticketIds).size !== ticketIds.length) {
    throw new InvalidRefundDecisionError("Un billet n'est demandé qu'une fois par remboursement.");
  }
  return [...ticketIds].sort().map((ticketId) => {
    const ticket = tickets.find(({ id }) => id === ticketId);
    if (ticket === undefined) {
      throw new RefundTicketNotInPurchaseError(ticketId);
    }
    refuseUnlessRefundable(ticket);
    return { ticketId, amountCents: ticket.priceCents, vatRatePercent: ticket.vatRatePercent };
  });
}

function refuseUnlessRefundable(ticket: PurchasedTicket): void {
  const block = refundBlockOf(ticket);
  if (block === "used") {
    throw new TicketAlreadyUsedError();
  }
  if (block === "refunded") {
    throw new TicketAlreadyRefundedError(ticket.id);
  }
  if (block === "rescheduled") {
    throw new RescheduledTicketNotRefundableError(ticket.id);
  }
  if (block === "resold") {
    throw new ResoldTicketNotRefundableError(ticket.id);
  }
  if (block === "transferred") {
    throw new TransferredTicketNotRefundableError(ticket.id);
  }
  if (!Number.isSafeInteger(ticket.priceCents) || ticket.priceCents < 0) {
    throw new InvalidRefundDecisionError("Le prix d'un billet est un nombre entier de centimes.");
  }
}
