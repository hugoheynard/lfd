import {
  InvoiceSeparationAlreadyEngagedError,
  InvoiceSeparationFollowsOriginError,
  InvoiceSeparationInPeriodQuoteError,
  InvoiceSeparationNotConcernedError,
  InvoiceSeparationPayerOnQuoteError,
  type NoPeriodInvoiceReason,
} from "../errors/invoice-separation-errors.js";
import type { AccountEngagement } from "../ports/account-order-engagement.js";
import type { QuotedOrder } from "../ports/quoted-orders.reader.js";
import type { PayerCommitmentTerms } from "../services/budget-commitment-rule.js";

/** Une commande citée par son numéro. */
export interface NamedOrder {
  readonly orderId: string;
  readonly orderNumber: string;
}

/** Une commande vivante née de celle du geste : son complément, ou son reliquat transformé. */
export interface SeparationRelative extends NamedOrder {
  /**
   * La commande dont elle partage toujours la facture : celle qu'elle complète,
   * ou elle-même quand elle est née d'un reliquat.
   */
  readonly leaderId: string;
  readonly separateOrderId: string | null;
}

/** L'état tel que l'adaptateur le relit — sous les verrous des lignes `orders` pour le geste. */
export interface OrderInvoiceSeparationSnapshot extends NamedOrder {
  readonly placedByUserId: string;
  /** Le payeur copié à la passation ; `null` sans société. */
  readonly payerCompanyId: string | null;
  readonly cancelled: boolean;
  /** Au compte d'une société (`settlementRegimeOf`) : la seule qu'une facture de période prend. */
  readonly onAccount: boolean;
  /** La commande qu'elle complète ; `null` : ce n'est pas un complément. */
  readonly supplementOf: NamedOrder | null;
  /** La commande dont la facture à part la porte ; `null` : facture habituelle. */
  readonly separateOrder: NamedOrder | null;
  /** Ses compléments, ses reliquats transformés et leurs compléments, au compte et vivants. */
  readonly relatives: readonly SeparationRelative[];
}

/** Ce que la comptabilité a fait d'une commande. */
export interface AccountingStanding {
  /** `null` : inconnu, refusé comme engagé. */
  readonly engagement: AccountEngagement | null;
  /** Le devis de période en attente qui la porte. */
  readonly quote: QuotedOrder | null;
}

/** Ce que les autres contextes disent du payeur et des commandes, relu avec l'état. */
export interface SeparationFacts {
  readonly payerInHouse: boolean;
  readonly payerTerms: PayerCommitmentTerms;
  /** Par commande : celle du geste et ses {@link SeparationRelative}. */
  readonly standings: ReadonlyMap<string, AccountingStanding>;
}

const UNKNOWN_STANDING: AccountingStanding = { engagement: null, quote: null };

/**
 * **La facture à part d'une commande** (plan
 * `documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`,
 * § 3) : une commande au compte fait sa propre facture à la clôture de son
 * payeur, avec ses compléments, tant que la comptabilité ne l'a pas prise.
 *
 * L'agrégat réunit la commande, ses compléments et ses reliquats transformés,
 * parce que la règle les lie :
 *
 * - **un complément partage toujours la facture de sa commande** : son prix
 *   « au prix d'origine » n'est juste que là. Il bouge avec elle, et le geste
 *   est refusé si l'un d'eux est engagé ;
 * - **un reliquat transformé** suit la marque de son origine tant qu'il n'est
 *   pas engagé. Déjà facturé ou en devis, il garde sa facture : partir à une
 *   autre clôture que son origine est son cas normal, et ne retient pas le
 *   geste. Mis à part pour lui-même, il garde aussi sa facture : deux
 *   commandes mises à part ne se regroupent pas. Il se met à part, ou se rend
 *   à la facture habituelle, par sa propre fiche.
 *
 * Pourquoi pas une méthode d'`Order` : voir `OrderBudgetCommitment`.
 */
export class OrderInvoiceSeparation {
  private readonly moved = new Map<string, string | null>();

  private constructor(private readonly state: OrderInvoiceSeparationSnapshot) {}

  static fromSnapshot(snapshot: OrderInvoiceSeparationSnapshot): OrderInvoiceSeparation {
    return new OrderInvoiceSeparation(snapshot);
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

  get payerCompanyId(): string | null {
    return this.state.payerCompanyId;
  }

  /** La commande dont la facture à part la porte, avant le geste. */
  get separateOrder(): NamedOrder | null {
    return this.state.separateOrder;
  }

  /** Toutes les commandes dont la comptabilité doit dire l'état. */
  get orderIds(): readonly string[] {
    return [this.state.orderId, ...this.state.relatives.map((relative) => relative.orderId)];
  }

  /** Les marques à écrire, par commande ; vide : rien n'a changé. */
  get pendingMarks(): ReadonlyMap<string, string | null> {
    return this.moved;
  }

  /** Pourquoi elle n'a pas de facture de période ; `null` : elle en a une. */
  noPeriodInvoice(payerInHouse: boolean): NoPeriodInvoiceReason | null {
    if (this.state.cancelled) {
      return "cancelled";
    }
    if (!this.state.onAccount) {
      return "not_on_account";
    }
    return payerInHouse ? "in_house" : null;
  }

  /**
   * **Mettre à part** : la commande et ses compléments font leur facture, avec
   * les reliquats transformés qui partageaient la sienne. Déjà à part, ce
   * n'est pas un geste : `false`.
   *
   * @throws voir {@link ensureMayChange}, et
   * @throws {InvoiceSeparationPayerOnQuoteError} le payeur est sur devis de période.
   */
  separate(facts: SeparationFacts): boolean {
    this.ensureMayChange(true, facts);
    if (this.state.separateOrder !== null) {
      return false;
    }
    this.move(this.state.orderId, facts);
    return true;
  }

  /**
   * **Rendre à la facture habituelle**, la commande et tout ce qui partageait
   * sa facture à part. Déjà rendue, ce n'est pas un geste : `false`.
   *
   * @throws voir {@link ensureMayChange}.
   */
  regroup(facts: SeparationFacts): boolean {
    this.ensureMayChange(false, facts);
    if (this.state.separateOrder === null) {
      return false;
    }
    this.move(null, facts);
    return true;
  }

  /**
   * Le refus que changer le choix d'aujourd'hui lèverait — l'écran le dit
   * avant le geste, par la règle même du geste ; `null` : il peut changer.
   */
  refusalToChange(facts: SeparationFacts): Error | null {
    return this.refusalOf(this.state.separateOrder === null, facts);
  }

  /**
   * @throws {InvoiceSeparationNotConcernedError} elle n'a pas de facture de période.
   * @throws {InvoiceSeparationFollowsOriginError} c'est un complément.
   * @throws {InvoiceSeparationAlreadyEngagedError} elle, ou un de ses compléments, est engagée.
   * @throws {InvoiceSeparationInPeriodQuoteError} l'une d'elles est dans un devis en attente.
   */
  private ensureMayChange(separate: boolean, facts: SeparationFacts): void {
    const refusal = this.refusalOf(separate, facts);
    if (refusal !== null) {
      throw refusal;
    }
  }

  private refusalOf(separate: boolean, facts: SeparationFacts): Error | null {
    const { orderNumber, supplementOf } = this.state;
    const reason = this.noPeriodInvoice(facts.payerInHouse);
    if (reason !== null) {
      return new InvoiceSeparationNotConcernedError(orderNumber, reason);
    }
    if (supplementOf !== null) {
      return new InvoiceSeparationFollowsOriginError(orderNumber, supplementOf.orderNumber);
    }
    const taken = this.takenRefusal(facts);
    if (taken !== null) {
      return taken;
    }
    const { payerTerms } = facts;
    return separate && payerTerms.kind === "public" && payerTerms.timing === "on_period_quote"
      ? new InvoiceSeparationPayerOnQuoteError()
      : null;
  }

  /** La commande ou l'un de ses compléments, déjà pris par la comptabilité. */
  private takenRefusal(facts: SeparationFacts): Error | null {
    const { orderId, orderNumber } = this.state;
    for (const member of [this.state, ...this.followersOf(orderId)]) {
      const { engagement, quote } = standingOf(member.orderId, facts);
      if (engagement?.kind !== "free") {
        return new InvoiceSeparationAlreadyEngagedError(
          member.orderNumber,
          engagement,
          orderNumber,
        );
      }
      if (quote !== null) {
        return new InvoiceSeparationInPeriodQuoteError(member.orderNumber, quote.quoteNumber);
      }
    }
    return null;
  }

  /** Pose la marque sur la commande, ses compléments, et les reliquats qui partagent sa facture. */
  private move(to: string | null, facts: SeparationFacts): void {
    const { orderId, relatives } = this.state;
    const before = this.state.separateOrder?.orderId ?? null;
    const leaders = relatives.filter(
      (relative) =>
        relative.leaderId === relative.orderId &&
        relative.separateOrderId === before &&
        [relative, ...this.followersOf(relative.orderId)].every((member) =>
          isFree(standingOf(member.orderId, facts)),
        ),
    );
    for (const leaderId of [orderId, ...leaders.map((leader) => leader.orderId)]) {
      this.moved.set(leaderId, to);
      for (const follower of this.followersOf(leaderId)) {
        this.moved.set(follower.orderId, to);
      }
    }
  }

  /** Les compléments d'une commande : ils partagent toujours sa facture. */
  private followersOf(leaderId: string): readonly SeparationRelative[] {
    return this.state.relatives.filter(
      (relative) => relative.leaderId === leaderId && relative.orderId !== leaderId,
    );
  }
}

function standingOf(orderId: string, facts: SeparationFacts): AccountingStanding {
  return facts.standings.get(orderId) ?? UNKNOWN_STANDING;
}

function isFree(standing: AccountingStanding): boolean {
  return standing.engagement?.kind === "free" && standing.quote === null;
}
