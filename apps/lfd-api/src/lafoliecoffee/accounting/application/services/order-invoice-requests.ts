import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Invoice } from "../../domain/entities/invoice.js";
import type { InvoiceOrderReference } from "../../domain/entities/invoice.types.js";
import {
  CreditNoteRequestRefusedError,
  type CreditNoteRefusalCode,
} from "../../domain/errors/credit-note-request-errors.js";
import { creditNoteVentilationOf } from "../../domain/services/credit-note-request.js";
import { InvoiceIssuer, type InvoiceIssuance } from "./invoice-issuer.js";

/** Pourquoi un remboursement réussi reste sans avoir — et qu'un humain doit le voir. */
export type RefundNotCreditedReason = "account_invoice" | "exceeds_invoice";

/** Le signal d'aujourd'hui, pour chaque code de refus de l'avoir. */
const REASON_OF_REFUSAL: Readonly<Record<CreditNoteRefusalCode, RefundNotCreditedReason>> = {
  credit_not_prepaid: "account_invoice",
  credit_exceeds_remaining: "exceeds_invoice",
};

/** L'avoir d'un remboursement : la facture corrigée, ses avoirs déjà émis, le montant TTC. */
export interface OrderCreditNoteRequest {
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly corrected: Invoice;
  /** Relus dans la transaction de l'appelant, ceux qu'il vient d'émettre compris. */
  readonly priorCreditNotes: readonly Invoice[];
  /** Les pièces citées de la facture que l'avoir reprend. */
  readonly orders: readonly InvoiceOrderReference[];
  readonly amountCents: number;
}

/** Un avoir émis, ou le signal qui dit pourquoi il ne l'a pas été. */
export type OrderCreditNoteOutcome =
  | { readonly kind: "credited"; readonly creditNote: Invoice }
  | { readonly kind: "not_credited"; readonly reason: RefundNotCreditedReason };

/**
 * **La seule porte par laquelle l'application demande une pièce**
 * (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 3.3).
 * Aucune autre classe n'injecte l'émetteur : un test d'architecture le tient
 * (`__tests__/order-invoice-requests-door.spec.ts`).
 *
 * - **Une facture** se construit sur des `GuardedOrderReferences` : ses bons
 *   ont été jugés par les gardes de leur chemin (`guardOrders`), et
 *   l'émission dit leurs manques avec ceux du vendeur et de l'acheteur.
 * - **Un avoir** ne passe pas par les gardes, comme il ne l'a jamais fait.
 *   Il est refusé par code avant de prendre un numéro
 *   (`creditNoteVentilationOf`), et le refus devient le signal du
 *   rapprochement : la boucle de l'appelant continue.
 *
 * Elle s'exécute dans l'unité de travail de l'appelant (l'émetteur la
 * rejoint).
 */
@Injectable()
export class OrderInvoiceRequests {
  constructor(
    private readonly issuer: InvoiceIssuer,
    private readonly ids: IdGenerator,
  ) {}

  /** @throws ce que l'émission refuse — sans numéro consommé. */
  invoice(request: InvoiceIssuance): Promise<Invoice> {
    return this.issuer.issue(request);
  }

  /** @throws ce que l'émission refuse d'autre que les deux codes de l'avoir. */
  async creditNote(request: OrderCreditNoteRequest): Promise<OrderCreditNoteOutcome> {
    let ventilation: ReturnType<typeof creditNoteVentilationOf>;
    try {
      ventilation = creditNoteVentilationOf(
        request.corrected,
        request.priorCreditNotes,
        request.amountCents,
      );
    } catch (error: unknown) {
      if (error instanceof CreditNoteRequestRefusedError) {
        return { kind: "not_credited", reason: REASON_OF_REFUSAL[error.refusal] };
      }
      throw error;
    }
    // L'identifiant n'est tiré que pour un avoir qui s'émet.
    const id = this.ids.next();
    const creditNote = await this.issuer.issue({
      legalEntityId: request.corrected.toState().legalEntityId,
      issuedOn: request.issuedOn,
      draft: (number) =>
        Invoice.creditNote({
          id,
          number,
          issuedOn: request.issuedOn,
          corrected: request.corrected,
          priorCreditNotes: request.priorCreditNotes,
          orders: request.orders,
          lines: ventilation.lines,
          vat: ventilation.vat,
        }),
    });
    return { kind: "credited", creditNote };
  }
}
