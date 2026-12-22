import { InvalidInvoiceCardSettlementError } from "../errors/invoice-card-settlement-errors.js";

/** Ce que la table `invoice_card_settlement` garde d'un règlement. */
export interface InvoiceCardSettlementState {
  readonly invoiceId: string;
  /** L'identifiant du paiement chez `payment`, OPAQUE pour le bloc. */
  readonly cardPaymentId: string;
  /** Le montant réellement encaissé, en centimes. */
  readonly amountCents: number;
  /** Le remboursé connu de ce paiement, en centimes. */
  readonly refundedCents: number;
  readonly settledAt: Date;
}

/** Ce qu'un paiement a fait au reste dû de la facture qu'il règle. */
export type CardSettlementVerdict =
  | { readonly kind: "exact" }
  | { readonly kind: "overpaid"; readonly excessCents: number }
  | { readonly kind: "underpaid"; readonly shortCents: number };

/**
 * **Le règlement d'une facture par carte** (plan
 * `plan-facture-payee-par-lien.md`, § 4.2, § 9.1 B3) — une facture, un
 * paiement. Il range le montant **réellement encaissé**, jamais le reste dû
 * : un écart se dit (`verdictAgainst`), il ne se corrige pas en réécrivant
 * l'argent. Seul le remboursé change ensuite ; un remboursement ne défait
 * pas le règlement — il se constate par un avoir.
 */
export class InvoiceCardSettlement {
  private constructor(
    private readonly state: Omit<InvoiceCardSettlementState, "refundedCents">,
    private refundedCentsValue: number,
  ) {}

  /** @throws {InvalidInvoiceCardSettlementError} identifiant vide, montant non entier ou non positif. */
  static record(input: Omit<InvoiceCardSettlementState, "refundedCents">): InvoiceCardSettlement {
    if (input.invoiceId.trim() === "" || input.cardPaymentId.trim() === "") {
      throw new InvalidInvoiceCardSettlementError(
        input.invoiceId,
        "la facture et le paiement sont nommés",
      );
    }
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
      throw new InvalidInvoiceCardSettlementError(
        input.invoiceId,
        `un montant encaissé entier et positif est attendu, reçu ${String(input.amountCents)}`,
      );
    }
    return new InvoiceCardSettlement({ ...input }, 0);
  }

  /** Relit une ligne : les mêmes gardes, et le remboursé borné par l'encaissé. */
  static restore(state: InvoiceCardSettlementState): InvoiceCardSettlement {
    const { refundedCents, ...recorded } = state;
    const settlement = InvoiceCardSettlement.record(recorded);
    settlement.noteRefunded(refundedCents);
    return settlement;
  }

  /** Ce paiement est-il celui qui la règle ? Un webhook rejoué le reconnaît. */
  isSettledBy(cardPaymentId: string): boolean {
    return this.state.cardPaymentId === cardPaymentId;
  }

  /**
   * L'encaissé face au reste dû à l'instant du paiement : un avoir posé entre
   * l'ouverture de la page et le paiement fait un trop-perçu.
   */
  verdictAgainst(dueCents: number): CardSettlementVerdict {
    const delta = this.state.amountCents - dueCents;
    if (delta > 0) {
      return { kind: "overpaid", excessCents: delta };
    }
    return delta < 0 ? { kind: "underpaid", shortCents: -delta } : { kind: "exact" };
  }

  /**
   * Le remboursé du paiement, tel que `payment` le recalcule. Rend `false`
   * quand il ne change pas.
   *
   * @throws {InvalidInvoiceCardSettlementError} négatif, non entier, ou au-delà de l'encaissé.
   */
  noteRefunded(refundedCents: number): boolean {
    if (
      !Number.isSafeInteger(refundedCents) ||
      refundedCents < 0 ||
      refundedCents > this.state.amountCents
    ) {
      throw new InvalidInvoiceCardSettlementError(
        this.state.invoiceId,
        `un remboursé de ${String(refundedCents)} c sort de 0 à ${String(this.state.amountCents)} c encaissés`,
      );
    }
    const changed = refundedCents !== this.refundedCentsValue;
    this.refundedCentsValue = refundedCents;
    return changed;
  }

  get invoiceId(): string {
    return this.state.invoiceId;
  }

  get amountCents(): number {
    return this.state.amountCents;
  }

  toState(): InvoiceCardSettlementState {
    return { ...this.state, refundedCents: this.refundedCentsValue };
  }
}
