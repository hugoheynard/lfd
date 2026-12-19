import { InvalidOrderRefundError } from "./refund-errors.js";

export interface OrderRefundSnapshot {
  readonly purchaseId: string;
  readonly legalEntityId: string;
  /** L'encaissé, tel que `payment` le recalcule. */
  readonly paidCents: number;
  /** Le remboursé réussi, toute nature. */
  readonly refundedCents: number;
  readonly updatedAt: Date;
}

export interface OrderRefundPosition {
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly paidCents: number;
  readonly refundedCents: number;
  readonly at: Date;
}

/**
 * **Ce que la commande a reçu de `payment`** (`plan-e5.md`, § 6.1) — la
 * projection d'une issue de remboursement. `payment` tient l'argent et
 * recalcule sa position à chaque issue ; la billetterie la recopie telle
 * quelle, sans la recompter. Le bilan lit ici l'argent rendu, jamais l'état
 * d'un billet : un billet annulé dont le remboursement est arrêté est encore
 * de l'argent dû.
 */
export class OrderRefund {
  private constructor(private readonly state: OrderRefundSnapshot) {}

  /**
   * @throws {InvalidOrderRefundError} un montant qui n'est pas un entier de
   *   centimes positif, ou un remboursé au-delà de l'encaissé.
   */
  static project(position: OrderRefundPosition): OrderRefund {
    const { purchaseId, legalEntityId, paidCents, refundedCents, at } = position;
    if (!isCents(paidCents) || !isCents(refundedCents)) {
      throw new InvalidOrderRefundError(
        "L'encaissé et le remboursé d'une commande sont des nombres entiers de centimes.",
      );
    }
    if (refundedCents > paidCents) {
      throw new InvalidOrderRefundError(
        `La commande ${purchaseId} serait remboursée de ${refundedCents} centimes pour ${paidCents} encaissés.`,
      );
    }
    return new OrderRefund({ purchaseId, legalEntityId, paidCents, refundedCents, updatedAt: at });
  }

  /** Tout l'encaissé est rendu. */
  get isComplete(): boolean {
    return this.state.paidCents > 0 && this.state.refundedCents === this.state.paidCents;
  }

  snapshot(): OrderRefundSnapshot {
    return this.state;
  }
}

function isCents(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
