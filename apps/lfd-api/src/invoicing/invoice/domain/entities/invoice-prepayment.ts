import type { InvoiceVatBreakdown } from "@lfd/money";

import { InvalidInvoiceError } from "../errors/invoice-errors.js";
import { assertCalendarDate } from "./invoice-invariants.js";
import {
  BANK_CARD,
  type InvoiceHead,
  type InvoicePaymentMeans,
  type InvoicePrepayment,
} from "./invoice.types.js";

/**
 * **Le plus grand arrondi (BT-114) qu'une facture admet**, en valeur absolue
 * — la même borne que le `CHECK invoice_rounding_bounds`. Un arrondi rattrape
 * des centimes, un par paiement et par taux ; dix euros n'en sont plus un.
 * L'application qui le demande le borne plus étroitement, à ce qu'elle sait
 * de ses paiements.
 */
export const MAX_INVOICE_ROUNDING_CENTS = 1_000;

/** L'arrondi (BT-114) de la pièce — nul sans « déjà payé ». */
export function roundingCentsOf(head: Pick<InvoiceHead, "prepayment">): number {
  return head.prepayment?.roundingCents ?? 0;
}

/** Le reste à payer (BT-115) : TTC + arrondi − déjà payé. */
export function amountDueCents(head: Pick<InvoiceHead, "prepayment" | "vat">): number {
  const prepayment = head.prepayment;
  return prepayment === null
    ? head.vat.totalCents
    : head.vat.totalCents + prepayment.roundingCents - prepayment.amountCents;
}

/**
 * **La facture acquittée** (BT-113, lot E5a) : la carte et le « déjà payé »
 * vont ensemble — une carte sans encaissement, ou un encaissement sans la
 * carte, n'existe pas ici. Le déjà payé est un entier positif qui ne
 * dépasse pas le TTC augmenté de l'arrondi, payé au plus tard le jour de
 * l'émission. L'arrondi est un entier borné (`MAX_INVOICE_ROUNDING_CENTS`) ;
 * hors facture acquittée, il ne peut pas s'écrire.
 *
 * @throws {InvalidInvoiceError}
 */
export function assertPrepayment(
  number: string,
  issuedOn: string,
  means: InvoicePaymentMeans | null,
  prepayment: InvoicePrepayment | null,
  vat: InvoiceVatBreakdown,
): void {
  const field = `déjà payé de ${number}`;
  if ((means?.code === BANK_CARD) !== (prepayment !== null)) {
    throw new InvalidInvoiceError(field, "la carte et le montant déjà payé vont ensemble");
  }
  if (prepayment === null) {
    return;
  }
  if (!Number.isSafeInteger(prepayment.amountCents) || prepayment.amountCents <= 0) {
    throw new InvalidInvoiceError(field, "un montant entier positif est attendu");
  }
  assertRounding(number, prepayment.roundingCents);
  const payable = vat.totalCents + prepayment.roundingCents;
  if (prepayment.amountCents > payable) {
    throw new InvalidInvoiceError(
      field,
      `${String(prepayment.amountCents)} c dépassent le TTC arrondi de ${String(payable)} c`,
    );
  }
  assertCalendarDate("date du paiement", prepayment.paidOn);
  if (prepayment.paidOn > issuedOn) {
    throw new InvalidInvoiceError(
      field,
      `payée le ${prepayment.paidOn}, après l'émission du ${issuedOn}`,
    );
  }
}

function assertRounding(number: string, roundingCents: number): void {
  if (
    !Number.isSafeInteger(roundingCents) ||
    Math.abs(roundingCents) > MAX_INVOICE_ROUNDING_CENTS
  ) {
    throw new InvalidInvoiceError(
      `arrondi de ${number}`,
      `un entier d'au plus ${String(MAX_INVOICE_ROUNDING_CENTS)} c en valeur absolue est attendu, ` +
        `reçu ${String(roundingCents)}`,
    );
  }
}
