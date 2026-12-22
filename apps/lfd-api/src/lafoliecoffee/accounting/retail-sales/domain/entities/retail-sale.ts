import type { VatShare } from "@lfd/money";

import {
  RefundExceedsRetailSaleError,
  RetailSaleTotalMismatchError,
  RetailSaleVatMismatchError,
  RetailSaleWithoutPaymentAccountError,
  type RetailSaleRefusedError,
} from "../errors/retail-sale-errors.js";
import type { RetailSaleAmounts } from "../value-objects/retail-sale-amounts.js";

/** `refund` : un remboursement réussi ; `cancellation` : il a échoué ensuite. */
export type RetailSaleMovementKind = "refund" | "cancellation";

/** Un mouvement de la vente. Ses montants sont positifs : la sorte dit le sens. */
export interface RetailSaleMovement {
  readonly id: string;
  /** Le remboursement par carte, opaque. */
  readonly refundId: string;
  readonly kind: RetailSaleMovementKind;
  readonly amounts: RetailSaleAmounts;
  /** Le compte d'encaissement du paiement remboursé. */
  readonly paymentAccount: string;
  readonly recordedAt: Date;
}

/** Un remboursement réussi de la commande, tel que la vente le lit. */
export interface SaleRefund {
  readonly refundId: string;
  readonly amountCents: number;
  /** Il rend un trop-perçu : le solde en tient déjà compte s'il précède la vente. */
  readonly adjustment: boolean;
  readonly paymentAccount: string;
}

/** Ce qu'une vente fige. */
export interface RetailSaleState {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly legalEntityId: string;
  /** Le jour du solde, `AAAA-MM-JJ` : celui du retrait ou de la livraison. */
  readonly settledOn: string;
  readonly amounts: RetailSaleAmounts;
  /** Les comptes qui ont encaissé la commande, sans doublon, dans l'ordre des paiements. */
  readonly paymentAccounts: readonly string[];
  /** Les ajustements antérieurs : le solde est déjà baissé d'autant. */
  readonly absorbedRefundIds: readonly string[];
  readonly recordedAt: Date;
}

/** Ce qu'il faut pour enregistrer une vente. */
export interface RecordRetailSaleInput extends Omit<RetailSaleState, "absorbedRefundIds"> {
  /** Le solde de la commande, que les montants par taux doivent égaler. */
  readonly billable: {
    readonly totalCents: number;
    readonly vatShares: readonly VatShare[];
  };
  /** Tous les remboursements déjà réussis. */
  readonly refunds: readonly SaleRefund[];
}

/** De quoi dater et nommer les mouvements. */
export interface MovementStamp {
  readonly nextId: () => string;
  readonly at: Date;
}

/**
 * **La vente à un particulier** — ce que la comptabilité retient d'une commande
 * payée par carte et livrée. Elle vaut, au centime, ce que le client a payé, et
 * ne se modifie jamais : un remboursement est un mouvement à part.
 *
 * Elle refuse des montants par taux qui ne font pas le solde, et une TVA qui
 * n'est pas la sienne : l'export comptable se lira sur elle seule.
 */
export class RetailSale {
  private readonly added: RetailSaleMovement[] = [];

  private constructor(
    private readonly state: RetailSaleState,
    private readonly stored: readonly RetailSaleMovement[],
    /** Vrai tant que la vente n'est pas écrite. */
    readonly isNew: boolean,
  ) {}

  /**
   * @throws {RetailSaleTotalMismatchError}
   * @throws {RetailSaleVatMismatchError}
   * @throws {RetailSaleWithoutPaymentAccountError}
   */
  static record(input: RecordRetailSaleInput): RetailSale {
    const { billable, refunds, ...state } = input;
    if (state.amounts.ttcCents !== billable.totalCents || billable.totalCents <= 0) {
      throw new RetailSaleTotalMismatchError(
        state.orderNumber,
        state.amounts.ttcCents,
        billable.totalCents,
      );
    }
    assertSameVat(state.orderNumber, state.amounts, billable.vatShares);
    const paymentAccounts = [...new Set(state.paymentAccounts)];
    if (paymentAccounts.length === 0 || paymentAccounts.some((account) => account === "")) {
      throw new RetailSaleWithoutPaymentAccountError(state.orderNumber);
    }
    const absorbedRefundIds = refunds
      .filter((refund) => refund.adjustment)
      .map((refund) => refund.refundId);
    return new RetailSale({ ...state, paymentAccounts, absorbedRefundIds }, [], true);
  }

  static fromState(state: RetailSaleState, movements: readonly RetailSaleMovement[]): RetailSale {
    return new RetailSale(state, movements, false);
  }

  toState(): RetailSaleState {
    return this.state;
  }

  get movements(): readonly RetailSaleMovement[] {
    return [...this.stored, ...this.added];
  }

  /** Les mouvements que ce passage ajoute : les seuls à écrire. */
  get newMovements(): readonly RetailSaleMovement[] {
    return this.added;
  }

  /** Ce qui reste de la vente, remboursements vivants déduits. */
  get remaining(): RetailSaleAmounts {
    return this.state.amounts.minus(this.liveRefunds().map((movement) => movement.amounts));
  }

  /**
   * **Suit les remboursements réussis de la commande**, tous donnés : un
   * remboursement neuf devient un mouvement, un remboursement qui n'y est plus
   * est annulé des montants inverses exacts. Une comparaison d'états, pas une
   * réaction à un fait : rejouée, ou servie dans le désordre, elle n'ajoute rien.
   *
   * Les annulations passent d'abord : elles rendent à la vente ce que le
   * remboursement suivant peut reprendre.
   *
   * 🔴 Un ajustement absorbé peut échouer après la vente, puis être rendu sous
   * un autre identifiant : le solde en tient déjà compte. Son remplaçant ne
   * prend donc que ce qui sépare la vente de l'argent gardé, et rien si elles
   * sont égales.
   *
   * @param chargedCents tout ce que la carte a encaissé.
   * @returns les remboursements qu'elle ne peut pas porter ; les autres sont suivis.
   */
  followRefunds(
    succeeded: readonly SaleRefund[],
    chargedCents: number,
    stamp: MovementStamp,
  ): readonly RetailSaleRefusedError[] {
    const known = new Set(succeeded.map((refund) => refund.refundId));
    for (const movement of this.liveRefunds()) {
      if (!known.has(movement.refundId)) {
        this.added.push({
          ...movement,
          id: stamp.nextId(),
          kind: "cancellation",
          recordedAt: stamp.at,
        });
      }
    }
    const fresh = succeeded.filter((refund) => !this.follows(refund.refundId));
    const absorbedOneFailed = this.state.absorbedRefundIds.some((id) => !known.has(id));
    if (!absorbedOneFailed) {
      return fresh.flatMap((refund) => this.refund(refund, stamp));
    }
    const keptCents = chargedCents - succeeded.reduce((sum, refund) => sum + refund.amountCents, 0);
    return [
      // Les retours d'abord : ce qui reste d'écart revient aux ajustements.
      ...fresh.filter((refund) => !refund.adjustment),
      ...fresh.filter((refund) => refund.adjustment),
    ].flatMap((refund) => {
      if (!refund.adjustment) {
        return this.refund(refund, stamp);
      }
      const excess = this.remaining.ttcCents - keptCents;
      const amountCents = Math.min(refund.amountCents, excess);
      return amountCents <= 0 ? [] : this.refund({ ...refund, amountCents }, stamp);
    });
  }

  private refund(refund: SaleRefund, stamp: MovementStamp): readonly RetailSaleRefusedError[] {
    const left = this.remaining;
    const amounts = left.shareOf(refund.amountCents);
    if (amounts === null) {
      return [
        new RefundExceedsRetailSaleError(this.state.orderNumber, refund.amountCents, left.ttcCents),
      ];
    }
    this.added.push({
      id: stamp.nextId(),
      refundId: refund.refundId,
      kind: "refund",
      amounts,
      paymentAccount: refund.paymentAccount,
      recordedAt: stamp.at,
    });
    return [];
  }

  private follows(refundId: string): boolean {
    return (
      this.state.absorbedRefundIds.includes(refundId) ||
      this.movements.some((movement) => movement.refundId === refundId)
    );
  }

  private liveRefunds(): readonly RetailSaleMovement[] {
    const cancelled = new Set(
      this.movements.filter((m) => m.kind === "cancellation").map((m) => m.refundId),
    );
    return this.movements.filter((m) => m.kind === "refund" && !cancelled.has(m.refundId));
  }
}

/** Le solde tait les taux sans TVA : un taux absent y vaut zéro. */
function assertSameVat(
  orderNumber: string,
  amounts: RetailSaleAmounts,
  shares: readonly VatShare[],
): void {
  const rates = new Set([...amounts.rates, ...shares].map((part) => part.rate));
  for (const rate of rates) {
    const settled = shares
      .filter((share) => share.rate === rate)
      .reduce((sum, share) => sum + share.amountCents, 0);
    if (settled !== amounts.vatOf(rate)) {
      throw new RetailSaleVatMismatchError(orderNumber, rate);
    }
  }
}
