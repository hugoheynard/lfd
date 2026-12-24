import { NO_TERMS_OF_USE, type AcceptedTermsOfUse } from "../../terms/domain/accepted-terms.js";
import {
  isResaleOver,
  type ResalePrice,
  type ResaleSettings,
} from "../../../programme/channels/index.js";
import { isInvoiceablePrice } from "../../invoices/domain/purchase-invoice-body.js";
import type { Ticket, TicketSnapshot } from "../../tickets/domain/ticket.js";
import {
  InvalidResalePriceError,
  ResaleClosedError,
  TicketNotResellableError,
} from "./resale-errors.js";
import { sellerReceives } from "./resale-terms.js";

/**
 * Où en est une annonce. Des valeurs écrites : elles gardent leur nom.
 * `withdrawn` : reprise par le vendeur ; `closed` : finie sans lui et sans
 * vente (l'heure, l'équipe, la soirée annulée ou reportée).
 */
export type ResaleListingState = "listed" | "withdrawn" | "closed" | "sold";

/** Ce que la vente fige, les trois ensemble. */
export interface ResaleSale {
  /** Ce que l'acheteur a payé. */
  readonly soldCents: number;
  /** Ce qui est dû au vendeur, frais retirés. */
  readonly dueCents: number;
  /** La commande qui l'a acheté. */
  readonly purchaseId: string;
}

export interface ResaleListingSnapshot extends AcceptedTermsOfUse {
  readonly id: string;
  readonly ticketId: string;
  /** La commande dont la carte sera remboursée. */
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  /** La règle promise au vendeur ; l'équipe peut changer la sienne, pas celle-ci. */
  readonly price: ResalePrice;
  /** Le prix du vendeur ; `null` si la règle n'est pas `seller`. */
  readonly askedCents: number | null;
  readonly paidCents: number;
  readonly feeCents: number;
  readonly state: ResaleListingState;
  readonly listedAt: Date;
  /** Posée si et seulement si l'annonce n'est plus vivante. */
  readonly settledAt: Date | null;
  /** Posée si et seulement si l'annonce est vendue. */
  readonly sale: ResaleSale | null;
}

/** Le tarif du billet, tel que le programme le vend aujourd'hui. */
export interface ResaleOfType {
  /** Un tarif caché, ou retiré : la page publique ne peut pas le montrer. */
  readonly hidden: boolean;
  /** Le taux auquel l'acheteur serait facturé ; `null` : aucun. */
  readonly vatRatePercent: number | null;
}

export interface ListingInput {
  readonly id: string;
  readonly ticket: Ticket;
  /** Le prix que le vendeur demande ; `null` quand la règle le fixe. */
  readonly askedCents: number | null;
  readonly settings: ResaleSettings;
  readonly type: ResaleOfType;
  /** L'ouverture des portes, lue au programme ; `null` : la séance n'existe plus. */
  readonly doorsAt: Date | null;
  readonly at: Date;
}

/**
 * **Un billet remis en vente** (`plan-e6.md`, § 6.2). Le vendeur le garde, QR
 * compris, tant que personne ne l'a acheté. `listed → sold | withdrawn | closed`.
 */
export class ResaleListing {
  private constructor(private state: ResaleListingSnapshot) {}

  /**
   * @throws {ResaleClosedError} la revente n'est pas ouverte, ou plus.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   * @throws {TicketNotResellableError} annulé, gratuit, offert, reçu, ou d'un tarif réservé.
   * @throws {InvalidResalePriceError} un prix manquant, en trop, ou hors bornes.
   */
  static open(input: ListingInput): ResaleListing {
    const { ticket, settings, at } = input;
    const { price } = settings;
    ticket.refuseIfUsed();
    if (price === null || isResaleOver(settings, input.doorsAt, at)) {
      throw new ResaleClosedError();
    }
    const row = ticket.snapshot();
    const refusal = resaleRefusalOf(row, settings, input.type);
    if (refusal !== null || row.purchaseId === null) {
      throw new TicketNotResellableError(refusal ?? NOT_PAID);
    }
    return new ResaleListing({
      id: input.id,
      ticketId: row.id,
      purchaseId: row.purchaseId,
      legalEntityId: row.legalEntityId,
      eventId: row.eventId,
      sessionId: row.sessionId,
      ticketTypeId: row.ticketTypeId,
      price,
      askedCents: checkedAsk(input, price),
      paidCents: row.print.priceCents,
      feeCents: settings.feeCents,
      state: "listed",
      listedAt: at,
      settledAt: null,
      sale: null,
      ...NO_TERMS_OF_USE,
    });
  }

  /** Les CGU que le vendeur a acceptées en la déposant. */
  agree(terms: AcceptedTermsOfUse): void {
    this.state = { ...this.state, ...terms };
  }

  static restore(snapshot: ResaleListingSnapshot): ResaleListing {
    if ((snapshot.state === "listed") !== (snapshot.settledAt === null)) {
      throw new InvalidResalePriceError(
        "Une annonce tranchée, et elle seule, porte sa date de fin.",
      );
    }
    if ((snapshot.state === "sold") !== (snapshot.sale !== null)) {
      throw new InvalidResalePriceError("Une annonce vendue, et elle seule, porte sa vente.");
    }
    return new ResaleListing(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  get ticketId(): string {
    return this.state.ticketId;
  }

  get isListed(): boolean {
    return this.state.state === "listed";
  }

  /**
   * Le billet est payé par quelqu'un d'autre (`plan-e6.md`, § 6.4) : ce qui est dû
   * au vendeur se fige ici, une fois.
   *
   * @throws {InvalidResalePriceError} déjà tranchée, ou un prix qui ne laisse rien au vendeur.
   */
  sell(soldCents: number, purchaseId: string, at: Date): ResaleSale {
    const dueCents = sellerReceives(this.state, soldCents);
    if (!this.isListed || !Number.isSafeInteger(soldCents) || dueCents <= 0) {
      throw new InvalidResalePriceError(
        `L'annonce ${this.id} ne peut pas se vendre à ${String(soldCents)} c : elle est tranchée, ou il ne resterait rien au vendeur.`,
      );
    }
    const sale = { soldCents, dueCents, purchaseId };
    this.state = { ...this.state, state: "sold", settledAt: at, sale };
    return sale;
  }

  /** Le vendeur reprend son billet. `false` : l'annonce était déjà tranchée. */
  withdraw(at: Date): boolean {
    return this.settle("withdrawn", at);
  }

  /** L'heure, l'équipe ou la soirée y met fin. `false` : elle était déjà tranchée. */
  close(at: Date): boolean {
    return this.settle("closed", at);
  }

  /** La même annonce : même règle, même prix, mêmes frais. */
  isSameAs(other: ResaleListing): boolean {
    const { price, askedCents, feeCents } = other.state;
    return (
      this.state.price === price &&
      this.state.askedCents === askedCents &&
      this.state.feeCents === feeCents
    );
  }

  snapshot(): ResaleListingSnapshot {
    return this.state;
  }

  private settle(state: "withdrawn" | "closed", at: Date): boolean {
    if (this.state.state !== "listed") {
      return false;
    }
    this.state = { ...this.state, state, settledAt: at };
    return true;
  }
}

const NOT_PAID =
  "Seul un billet payé se revend : un billet gratuit ou offert se rend, ou se donne à quelqu'un.";

/**
 * Pourquoi ce billet ne se revend pas, en une phrase ; `null` : il se revend.
 * « Mes billets » pose la même question pour ne montrer que le geste possible.
 */
export function resaleRefusalOf(
  ticket: TicketSnapshot,
  { price, feeCents }: ResaleSettings,
  { hidden, vatRatePercent }: ResaleOfType,
): string | null {
  const paidCents = ticket.print.priceCents;
  if (ticket.state !== "valid") {
    return "Ce billet n'est plus valable : il ne se revend pas. Rechargez la page de vos billets.";
  }
  if (ticket.transferId !== null) {
    return "Ce billet vous a été donné : l'argent d'une revente irait à la personne qui l'a payé. Vous pouvez le donner à votre tour.";
  }
  if (ticket.purchaseId === null || paidCents === 0) {
    return NOT_PAID;
  }
  if (hidden) {
    return "Ce billet a été pris à un tarif réservé : il ne se revend pas ici. Écrivez à l'organisateur.";
  }
  if (sellerReceives({ paidCents, feeCents }, paidCents) <= 0) {
    return "Les frais de revente dépassent le prix de ce billet : vous ne recevriez rien. Vous pouvez le donner à quelqu'un.";
  }
  const fixed = price === "paid" ? paidCents : null;
  if (vatRatePercent === null || (fixed !== null && !isInvoiceablePrice(fixed, vatRatePercent))) {
    return "Ce billet ne peut pas être revendu ici : sa facture ne pourrait pas être établie. Écrivez à l'organisateur.";
  }
  return null;
}

/** Le prix demandé, quand c'est au vendeur de le fixer ; `null` sinon. */
function checkedAsk(
  { askedCents, settings, ticket, type }: ListingInput,
  price: ResalePrice,
): number | null {
  if (price !== "seller") {
    if (askedCents !== null) {
      throw new InvalidResalePriceError(
        "Le prix de revente est fixé par l'organisateur : rechargez la page, puis remettez le billet en vente.",
      );
    }
    return null;
  }
  const paidCents = ticket.snapshot().print.priceCents;
  if (askedCents === null || !Number.isSafeInteger(askedCents) || askedCents > paidCents) {
    throw new InvalidResalePriceError("Donnez un prix de vente, au plus celui que vous avez payé.");
  }
  if (sellerReceives({ paidCents, feeCents: settings.feeCents }, askedCents) <= 0) {
    throw new InvalidResalePriceError(
      "À ce prix, il ne vous resterait rien : demandez un prix plus élevé.",
    );
  }
  if (type.vatRatePercent === null || !isInvoiceablePrice(askedCents, type.vatRatePercent)) {
    throw new InvalidResalePriceError(
      "Ce prix ne peut pas figurer sur une facture au centime près : changez-le d'un centime.",
    );
  }
  return askedCents;
}
