import {
  EventCustomerForInternalError,
  EventHouseForCustomerError,
  EventInternalQuoteError,
  EventQuoteBuyerMismatchError,
  EventQuoteLinkedError,
  EventQuoteWithoutCustomerError,
} from "../errors/event-purpose-errors.js";
import type { EventOrderTerms } from "./event-order-terms.js";

/** Pour une de nos maisons et sans facture, ou pour un client. */
export const EVENT_KINDS = ["internal", "customer"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Le devis tel que la comptabilité le sert au moment du geste. */
export interface EventQuoteStanding {
  readonly id: string;
  readonly number: string;
  /** Le client du devis ; `null` pour un acheteur ponctuel. */
  readonly companyId: string | null;
}

/**
 * **Pour qui est l'événement** : interne ou client, et le devis qui le facture.
 * Immuable ; le client, lui, vit dans les termes et se juge contre ce type.
 */
export class EventPurpose {
  private constructor(
    /** `null` tant que personne ne l'a dit. */
    readonly kind: EventKind | null,
    readonly quoteId: string | null,
  ) {}

  static readonly unknown = new EventPurpose(null, null);

  static rehydrate(kind: EventKind | null, quoteId: string | null): EventPurpose {
    return new EventPurpose(kind, quoteId);
  }

  /**
   * Le client déjà enregistré n'est pas effacé : s'il ne va plus avec le type,
   * l'écran le donne à revoir, et le prochain enregistrement le juge.
   *
   * @throws {EventQuoteLinkedError} un événement qui a un devis ne devient pas interne.
   */
  withKind(kind: EventKind): EventPurpose {
    if (kind === "internal" && this.quoteId !== null) {
      throw new EventQuoteLinkedError("le passer en interne");
    }
    return new EventPurpose(kind, this.quoteId);
  }

  /**
   * @throws {EventInternalQuoteError} un événement interne ne se facture pas.
   * @throws {EventQuoteWithoutCustomerError} le client n'est pas encore enregistré.
   * @throws {EventQuoteBuyerMismatchError} le devis est au nom d'un autre.
   */
  withQuote(quote: EventQuoteStanding, terms: EventOrderTerms | null): EventPurpose {
    if (this.kind === "internal" || terms?.settlement === "in_house") {
      throw new EventInternalQuoteError();
    }
    if (terms === null) {
      throw new EventQuoteWithoutCustomerError();
    }
    if (quote.companyId !== terms.companyId) {
      throw new EventQuoteBuyerMismatchError(quote.number, terms.companyName);
    }
    return new EventPurpose(this.kind, quote.id);
  }

  withoutQuote(): EventPurpose {
    return new EventPurpose(this.kind, null);
  }

  /**
   * @throws {EventCustomerForInternalError} interne, et le client n'est pas une maison.
   * @throws {EventHouseForCustomerError} pour un client, et c'est une de nos maisons.
   * @throws {EventQuoteLinkedError} le devis rattaché est au nom d'un autre client.
   */
  assertAccepts(next: EventOrderTerms, current: EventOrderTerms | null): void {
    const forHouse = next.settlement === "in_house";
    if (this.kind === "internal" && !forHouse) {
      throw new EventCustomerForInternalError(next.companyName);
    }
    if (this.kind === "customer" && forHouse) {
      throw new EventHouseForCustomerError(next.companyName);
    }
    if (this.quoteId !== null && next.companyId !== current?.companyId) {
      throw new EventQuoteLinkedError("changer de client");
    }
  }
}
