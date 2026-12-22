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
 * **Le « déjà payé » (BT-113) d'une facture carte.** Il ne vient qu'avec la
 * carte (code 48) : un encaissement sans la carte n'existe pas ici. La carte
 * sans déjà payé est la facture **à payer par carte**, par son lien — son
 * échéance est jugée par {@link assertCardToPayDue}. Le déjà payé est un
 * entier positif qui ne dépasse pas le TTC augmenté de l'arrondi, payé au
 * plus tard le jour de l'émission. L'arrondi est un entier borné
 * (`MAX_INVOICE_ROUNDING_CENTS`) ; sans déjà payé, il ne peut pas s'écrire.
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
  if (prepayment === null) {
    return;
  }
  if (means?.code !== BANK_CARD) {
    throw new InvalidInvoiceError(field, "un montant déjà payé ne vient qu'avec le moyen carte");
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

/**
 * **La facture à payer par carte porte son échéance** : au moyen carte sans
 * déjà payé, rien n'est encore encaissé — sans échéance, elle se lirait comme
 * un avoir. Le `CHECK invoice_card_to_pay_has_due_on` le tient en base ;
 * jugé à l'émission et relu au chargement.
 *
 * @throws {InvalidInvoiceError}
 */
export function assertCardToPayDue(
  number: string,
  head: Pick<InvoiceHead, "paymentMeans" | "prepayment" | "dueOn">,
): void {
  if (head.paymentMeans?.code === BANK_CARD && head.prepayment === null && head.dueOn === null) {
    throw new InvalidInvoiceError(
      "date d'échéance",
      `la facture ${number} est à payer par carte et n'a pas d'échéance : ` +
        "une facture carte sans montant déjà payé porte l'échéance de son règlement",
    );
  }
}

/**
 * **À payer par carte** : le moyen carte (48) sans déjà payé — la facture
 * qu'un lien de paiement règle. Une carte avec déjà payé est acquittée (E5a).
 */
export function isCardToPay(head: Pick<InvoiceHead, "paymentMeans" | "prepayment">): boolean {
  return head.paymentMeans?.code === BANK_CARD && head.prepayment === null;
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
