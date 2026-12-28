import { instantToLocal } from "@lfd/contracts";

import { rescheduledRefundWindow } from "./rescheduled-refund-window.js";

import type { PurchaseState } from "../../purchase/domain/purchase.js";
import { TicketAlreadyUsedError } from "../../tickets/domain/ticket-errors.js";
import type { TicketState } from "../../tickets/domain/ticket.js";
import {
  BuyerRefundNotOfferedError,
  BuyerRefundWindowClosedError,
  InvalidRefundWishError,
  RefundWishForUnpaidTicketError,
  RefundWishTicketClosedError,
} from "./refund-wish-errors.js";

/**
 * Pourquoi l'acheteur demande : de lui-même (dans le délai de l'événement), ou
 * parce que sa séance a été reportée (`plan-e5.md`, q5 : jusqu'à la veille).
 * Des valeurs écrites, le même mot que le motif de la décision qui les accorde.
 */
export const REFUND_WISH_REASONS = ["buyer_request", "rescheduled_refund"] as const;
export type RefundWishReason = (typeof REFUND_WISH_REASONS)[number];

export type RefundWishState = "pending" | "granted" | "lapsed";

/** Pourquoi une demande tombe d'elle-même. Des valeurs écrites : elles gardent leur nom. */
export const REFUND_WISH_LAPSES = [
  "ticket_used",
  "session_started",
  "ticket_refunded",
  "session_rescheduled",
] as const;
export type RefundWishLapse = (typeof REFUND_WISH_LAPSES)[number];

export interface RefundWishSnapshot {
  readonly id: string;
  readonly ticketId: string;
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly reason: RefundWishReason;
  readonly state: RefundWishState;
  readonly requestedAt: Date;
  readonly settledAt: Date | null;
  readonly settledBy: string | null;
  readonly decisionId: string | null;
  readonly lapseReason: RefundWishLapse | null;
}

/** Le billet tel que la demande le juge, sous le verrou de sa commande. */
export interface WishedTicket {
  readonly id: string;
  readonly purchaseId: string | null;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly state: TicketState;
  /** Une décision l'a déjà rendu. */
  readonly refunded: boolean;
  /** Annulé par un report : son réémis tient la place, et l'argent. */
  readonly rescheduled: boolean;
  /** Réémis par un report : il se rend jusqu'à la veille de sa séance (q5). */
  readonly reissued: boolean;
  /** La commande qui l'a payé n'a plus rien à rendre : remboursée, à la main ou en entier. */
  readonly purchaseClosed: boolean;
}

export interface AskRefundInput {
  readonly id: string;
  readonly ticket: WishedTicket;
  /** Le délai de l'événement ; `null` : pas de remboursement à la demande. */
  readonly hoursBefore: number | null;
  /** Le début de la séance, lu au moment de la demande. */
  readonly startsAt: Date;
  readonly at: Date;
}

const HOUR_MS = 3_600_000;

/** Ce qu'une validation fait d'une demande : la rendre, ou la laisser tomber. */
export type RefundWishVerdict = "grant" | RefundWishLapse;

/**
 * **La demande de remboursement de l'acheteur** (`plan-e5.md`, § 12.2 q3 et
 * § 12.5). Elle ne rend rien : le billet reste valable tant qu'une personne
 * ne l'a pas validée, et l'argent ne part que par une décision de
 * remboursement (« rien ne se rembourse sans une personne », § 2).
 *
 * `pending → granted | lapsed`, une fois. Le délai se juge à la demande : un
 * billet réémis par un report se rend jusqu'à la veille de sa nouvelle séance
 * (`rescheduled_refund`), sinon dans le délai de l'événement (`buyer_request`).
 * À la validation, une demande tombe d'elle-même si le billet est entré, a
 * été reporté, est déjà remboursé, ou si la séance a commencé.
 */
export class RefundWish {
  private constructor(private state: RefundWishSnapshot) {}

  /**
   * @throws {RefundWishForUnpaidTicketError} un billet gratuit ou offert.
   * @throws {BuyerRefundNotOfferedError} l'événement ne le permet pas.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   * @throws {RefundWishTicketClosedError} le billet est déjà annulé ou remboursé.
   * @throws {BuyerRefundWindowClosedError} le délai est passé.
   */
  static ask({ id, ticket, hoursBefore, startsAt, at }: AskRefundInput): RefundWish {
    if (ticket.purchaseId === null) {
      throw new RefundWishForUnpaidTicketError();
    }
    const afterReschedule =
      ticket.reissued && at.getTime() < rescheduledRefundWindow(startsAt).closesAt.getTime();
    if (hoursBefore === null && !afterReschedule) {
      throw new BuyerRefundNotOfferedError();
    }
    if (ticket.state === "used") {
      throw new TicketAlreadyUsedError();
    }
    if (ticket.state === "cancelled" || ticket.refunded || ticket.purchaseClosed) {
      throw new RefundWishTicketClosedError();
    }
    if (!afterReschedule) {
      const deadline = new Date(startsAt.getTime() - (hoursBefore ?? 0) * HOUR_MS);
      if (at.getTime() >= deadline.getTime()) {
        throw new BuyerRefundWindowClosedError(instantToLocal(deadline));
      }
    }
    return new RefundWish({
      id,
      ticketId: ticket.id,
      purchaseId: ticket.purchaseId,
      legalEntityId: ticket.legalEntityId,
      eventId: ticket.eventId,
      reason: afterReschedule ? "rescheduled_refund" : "buyer_request",
      state: "pending",
      requestedAt: at,
      settledAt: null,
      settledBy: null,
      decisionId: null,
      lapseReason: null,
    });
  }

  /** Relue de la base ; ses invariants sont aussi tenus par ses contraintes. */
  static restore(snapshot: RefundWishSnapshot): RefundWish {
    const { state, settledAt, decisionId, lapseReason } = snapshot;
    if (
      (state === "pending") !== (settledAt === null) ||
      (state === "granted") !== (decisionId !== null) ||
      (state === "lapsed") !== (lapseReason !== null)
    ) {
      throw new InvalidRefundWishError(
        "Une demande tranchée porte sa date ; accordée, sa décision ; tombée, sa raison.",
      );
    }
    return new RefundWish(snapshot);
  }

  /**
   * Ce que la validation fera de cette demande, jugé sur le billet sous le
   * verrou de sa commande et sur l'horloge : sans effet.
   */
  static verdictOf(ticket: WishedTicket, startsAt: Date, at: Date): RefundWishVerdict {
    if (ticket.state === "used") {
      return "ticket_used";
    }
    if (ticket.rescheduled) {
      return "session_rescheduled";
    }
    if (ticket.refunded || ticket.purchaseClosed) {
      return "ticket_refunded";
    }
    if (at.getTime() >= startsAt.getTime()) {
      return "session_started";
    }
    return "grant";
  }

  get id(): string {
    return this.state.id;
  }

  get ticketId(): string {
    return this.state.ticketId;
  }

  get purchaseId(): string {
    return this.state.purchaseId;
  }

  get eventId(): string {
    return this.state.eventId;
  }

  get reason(): RefundWishReason {
    return this.state.reason;
  }

  get isPending(): boolean {
    return this.state.state === "pending";
  }

  /** @throws {InvalidRefundWishError} déjà tranchée. */
  grant(decisionId: string, by: string, at: Date): void {
    this.settle(by, at);
    this.state = { ...this.state, state: "granted", decisionId, settledAt: at, settledBy: by };
  }

  /** @throws {InvalidRefundWishError} déjà tranchée. */
  lapse(reason: RefundWishLapse, by: string, at: Date): void {
    this.settle(by, at);
    this.state = {
      ...this.state,
      state: "lapsed",
      lapseReason: reason,
      settledAt: at,
      settledBy: by,
    };
  }

  snapshot(): RefundWishSnapshot {
    return this.state;
  }

  private settle(by: string, at: Date): void {
    if (!this.isPending) {
      throw new InvalidRefundWishError(
        `La demande ${this.state.id} est déjà tranchée : elle ne change plus.`,
      );
    }
    if (by.trim() === "" || Number.isNaN(at.getTime())) {
      throw new InvalidRefundWishError("Une demande se tranche par une personne, à une heure.");
    }
  }
}

/** La commande n'a plus rien à rendre par une décision de billets. */
export function isPurchaseClosed(state: PurchaseState, wholeRefunded: boolean): boolean {
  return wholeRefunded || state !== "paid";
}
