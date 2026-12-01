import type { AccountEngagement } from "../ports/account-order-engagement.js";
import type { QuotedOrder } from "../ports/quoted-orders.reader.js";
import {
  ExternalOrderNumberAlreadyInvoicedError,
  ExternalOrderNumberInPeriodQuoteError,
} from "../errors/external-order-number-errors.js";
import { externalOrderNumberFor } from "../services/external-order-number-rule.js";
import type { ExternalOrderNumber } from "../value-objects/external-order-number.js";

/** L'état tel que l'adaptateur le relit, sous le verrou de la ligne `orders`. */
export interface OrderExternalOrderNumberSnapshot {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedByUserId: string;
  /** La société QUI COMMANDE ; `null` : une commande personnelle. */
  readonly companyId: string | null;
  readonly number: ExternalOrderNumber | null;
}

/**
 * **La référence de commande du client, corrigée** (plan
 * `plan-numero-de-commande-externe.md`, X5, X16 et Q3) — par l'équipe ou par
 * le client, tant que la comptabilité n'a pas pris la commande. Un geste à
 * part de la révision, comme l'engagement budgétaire : une référence
 * manquante se découvre souvent à la livraison.
 *
 * Pourquoi pas une méthode d'`Order` : `Order` est l'agrégat de PASSATION,
 * il ne se recharge pas. Cet agrégat-ci, sur la même ligne `orders`, porte la
 * règle de la correction : pas sur une commande que la comptabilité a
 * engagée, ni sur une commande qui attend son numéro d'engagement sur un
 * devis de période ; et la règle de la passation pour ce qui est posé —
 * effacer est toujours permis, poser demande le réglage coché.
 */
export class OrderExternalOrderNumber {
  private corrected: ExternalOrderNumber | null | undefined = undefined;

  private constructor(private readonly state: OrderExternalOrderNumberSnapshot) {}

  static fromSnapshot(snapshot: OrderExternalOrderNumberSnapshot): OrderExternalOrderNumber {
    return new OrderExternalOrderNumber(snapshot);
  }

  get orderId(): string {
    return this.state.orderId;
  }

  get orderNumber(): string {
    return this.state.orderNumber;
  }

  get placedByUserId(): string {
    return this.state.placedByUserId;
  }

  get companyId(): string | null {
    return this.state.companyId;
  }

  /** La référence avant le geste. */
  get before(): ExternalOrderNumber | null {
    return this.state.number;
  }

  /** La référence à écrire ; `undefined` : rien n'a changé. */
  get pendingNumber(): ExternalOrderNumber | null | undefined {
    return this.corrected;
  }

  /**
   * Corrige la référence. La même qu'avant n'est pas un geste : `false`.
   *
   * @param accepted le réglage de la société de la commande ; `false` sans société.
   * @param engagement ce que la comptabilité en a fait, relu sous le même
   *   verrou ; `null` : inconnu, refusé comme engagé.
   * @param quote le devis de période en attente qui la porte, relu sous le
   *   même verrou.
   * @throws {ExternalOrderNumberAlreadyInvoicedError} la commande est engagée.
   * @throws {ExternalOrderNumberInPeriodQuoteError} la commande est dans un devis en attente.
   * @throws voir `externalOrderNumberFor` — la règle de la passation.
   */
  correct(
    entered: string | null,
    accepted: boolean,
    engagement: AccountEngagement | null,
    quote: QuotedOrder | null,
  ): boolean {
    if (engagement === null || engagement.kind !== "free") {
      throw new ExternalOrderNumberAlreadyInvoicedError(
        this.state.orderNumber,
        engagement?.kind === "invoiced" ? engagement.invoiceNumber : null,
      );
    }
    if (quote !== null) {
      throw new ExternalOrderNumberInPeriodQuoteError(this.state.orderNumber, quote.quoteNumber);
    }
    const next = externalOrderNumberFor(entered, accepted);
    const before = this.state.number;
    if (next === null ? before === null : next.sameAs(before)) {
      return false;
    }
    this.corrected = next;
    return true;
  }
}
