import type { InvoiceVatBreakdown, InvoiceVatCategory } from "@lfd/money";

import {
  CreditNoteExceedsInvoiceError,
  InvalidInvoiceError,
  InvoiceTotalsMismatchError,
} from "../errors/invoice-errors.js";
import {
  BANK_CARD,
  SEPA_CREDIT_TRANSFER,
  SEPA_DIRECT_DEBIT,
  type InvoiceLineInput,
  type InvoicePaymentMeans,
  type InvoicePrepayment,
} from "./invoice.types.js";

/**
 * Les invariants de la facture, purs — appelés par les factories de
 * `Invoice`. Coupés de l'entité pour qu'elle reste lisible ; aucun autre
 * appelant (vérifié le 2026-10-08).
 */

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;
const SHA256_PATTERN = /^[0-9a-f]{64}$/u;
const FEBRUARY = 2;
const LEAP_FEBRUARY_DAYS = 29;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** `AAAA-MM-JJ`, un jour qui existe. @throws {InvalidInvoiceError} */
export function assertCalendarDate(field: string, value: string): void {
  const match = DATE_PATTERN.exec(value);
  const [year, month, day] = [Number(match?.[1]), Number(match?.[2]), Number(match?.[3])];
  if (match === null || month < 1 || month > DAYS_IN_MONTH.length || day < 1) {
    throw new InvalidInvoiceError(field, `date AAAA-MM-JJ attendue, reçu « ${value} »`);
  }
  if (day > daysIn(year, month)) {
    throw new InvalidInvoiceError(field, `le ${value} n'existe pas`);
  }
}

function daysIn(year: number, month: number): number {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return month === FEBRUARY && leap ? LEAP_FEBRUARY_DAYS : (DAYS_IN_MONTH[month - 1] ?? 0);
}

/** Une empreinte SHA-256 en hexadécimal minuscule. @throws {InvalidInvoiceError} */
export function assertSha256(value: string): void {
  if (!SHA256_PATTERN.test(value)) {
    throw new InvalidInvoiceError(
      "empreinte du document",
      "SHA-256 en 64 caractères hexadécimaux attendu",
    );
  }
}

/**
 * La ventilation se recompose : marchandise des lignes par taux, base
 * imposable = marchandise − remises + frais, Σ bases = total HT, Σ TVA = total
 * TVA, TTC = HT + TVA. Une ventilation qui ne tombe pas juste est un défaut
 * d'assemblage, jamais corrigé ici. @throws {InvoiceTotalsMismatchError}
 */
export function assertTotals(
  number: string,
  lines: readonly Pick<InvoiceLineInput, "vatRate" | "amountCents">[],
  vat: InvoiceVatBreakdown,
): void {
  const fail = (reason: string): never => {
    throw new InvoiceTotalsMismatchError(number, reason);
  };
  for (const category of vat.categories) {
    const goods = sum(lines.filter((l) => l.vatRate === category.rate).map((l) => l.amountCents));
    if (goods !== category.goodsHtCents) {
      fail(
        `marchandise à ${String(category.rate)} % : lignes ${String(goods)} c, ventilation ${String(category.goodsHtCents)} c`,
      );
    }
    if (
      taxableBaseOf(category) !== category.taxableBaseCents ||
      category.taxableBaseCents < 0 ||
      category.vatCents < 0
    ) {
      fail(`base imposable à ${String(category.rate)} % incohérente`);
    }
  }
  const rates = new Set(vat.categories.map((category) => category.rate));
  if (lines.some((line) => !rates.has(line.vatRate))) {
    fail("une ligne porte un taux absent de la ventilation");
  }
  if (sum(vat.categories.map((c) => c.taxableBaseCents)) !== vat.taxableBaseCents) {
    fail("Σ bases imposables ≠ total HT");
  }
  if (sum(vat.categories.map((c) => c.vatCents)) !== vat.vatCents) {
    fail("Σ TVA par taux ≠ total TVA");
  }
  if (vat.taxableBaseCents + vat.vatCents !== vat.totalCents) {
    fail("TTC ≠ HT + TVA");
  }
}

function taxableBaseOf(category: InvoiceVatCategory): number {
  const allowances = sum(category.allowances.map((part) => part.amountCents));
  const charges = sum(category.charges.map((part) => part.amountCents));
  return category.goodsHtCents - allowances + charges;
}

/** La facture qu'un avoir corrige, telle que le plafond la lit. */
export interface CorrectedInvoiceFigures {
  readonly number: string;
  readonly vat: InvoiceVatBreakdown;
  readonly nothingDue: boolean;
}

/**
 * L'avoir ne rend pas plus que ce qui reste à corriger, taux par taux : sa
 * base et sa TVA, ajoutées à celles des avoirs déjà émis sur la même facture,
 * ne dépassent pas celles de la facture. Un taux absent de la facture n'a
 * rien à corriger. Un avoir porte un montant positif, sauf contre une facture
 * rien à payer : l'avoir à zéro est le seul geste qui l'annule (plan des
 * commandes à zéro, § 2.4). @throws {CreditNoteExceedsInvoiceError}
 */
export function assertWithinCorrected(
  corrected: CorrectedInvoiceFigures,
  prior: readonly InvoiceVatBreakdown[],
  credit: InvoiceVatBreakdown,
): void {
  const correctedNumber = corrected.number;
  if (credit.totalCents < 0 || (credit.totalCents === 0 && !corrected.nothingDue)) {
    throw new CreditNoteExceedsInvoiceError(
      correctedNumber,
      0,
      "un avoir porte un montant positif",
    );
  }
  for (const category of credit.categories) {
    const invoiced = corrected.vat.categories.find((c) => c.rate === category.rate);
    if (invoiced === undefined) {
      throw new CreditNoteExceedsInvoiceError(
        correctedNumber,
        category.rate,
        "taux absent de la facture",
      );
    }
    const already = prior.flatMap((b) => b.categories.filter((c) => c.rate === category.rate));
    const baseLeft = invoiced.taxableBaseCents - sum(already.map((c) => c.taxableBaseCents));
    const vatLeft = invoiced.vatCents - sum(already.map((c) => c.vatCents));
    if (category.taxableBaseCents > baseLeft || category.vatCents > vatLeft) {
      throw new CreditNoteExceedsInvoiceError(
        correctedNumber,
        category.rate,
        `reste ${String(baseLeft)} c HT et ${String(vatLeft)} c de TVA`,
      );
    }
  }
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** BT-89 : une RUM, 35 caractères au plus (SEPA). */
const MANDATE_REFERENCE_MAX = 35;

export function assertPaymentMeans(means: InvoicePaymentMeans | null): void {
  if (means === null || means.code !== SEPA_DIRECT_DEBIT) {
    return;
  }
  const reference = means.mandateReference;
  if (reference.trim() === "" || reference.length > MANDATE_REFERENCE_MAX) {
    throw new InvalidInvoiceError(
      "moyen de paiement",
      `RUM « ${reference} » vide ou plus longue que ${String(MANDATE_REFERENCE_MAX)} caractères`,
    );
  }
}

/**
 * **Une facture au virement dit où virer** (BT-84, K10) : le compte de
 * l'entité figé sur le vendeur. Sans lui, la pièce demanderait un virement
 * sans dire vers quel compte. Jugé à l'émission seulement : une facture émise
 * reste émise.
 *
 * @throws {InvalidInvoiceError}
 */
export function assertTransferPayee(means: InvoicePaymentMeans | null, creditorIban: string): void {
  if (means?.code === SEPA_CREDIT_TRANSFER && creditorIban.trim() === "") {
    throw new InvalidInvoiceError(
      "moyen de paiement",
      "facture au virement sans IBAN de l'entité : renseignez le compte créancier de l'entité " +
        "(Comptabilité › Entités), puis relancez l'émission",
    );
  }
}

/**
 * **La facture acquittée** (BT-113, lot E5a) : la carte et le « déjà payé »
 * vont ensemble — une carte sans encaissement, ou un encaissement sans la
 * carte, n'existe pas ici. Le déjà payé est un entier positif qui ne
 * dépasse pas le TTC, payé au plus tard le jour de l'émission.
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
  if (prepayment.amountCents > vat.totalCents) {
    throw new InvalidInvoiceError(
      field,
      `${String(prepayment.amountCents)} c dépassent le TTC de ${String(vat.totalCents)} c`,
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
 * **Rien à payer** (plan des commandes à zéro, § 2.4) : permis à total nul
 * seulement, et alors sans échéance, sans moyen et sans « déjà payé ». Dans
 * l'autre sens, une facture à total nul EST rien à payer : aucune émission ne
 * produit une facture à zéro qui appelle un paiement (la facture carte d'un
 * bon tout remboursé n'est pas émise, `card-invoicing.ts`, relu le
 * 2026-12-05). Une facture à payer porte son échéance — sans quoi elle se
 * lirait comme un avoir. Jugé à l'émission.
 *
 * @throws {InvalidInvoiceError}
 */
export function assertNothingDueAtIssue(
  number: string,
  claim: NothingDueClaim,
  vat: InvoiceVatBreakdown,
): void {
  if (!claim.nothingDue) {
    if (vat.totalCents === 0) {
      throw new InvalidInvoiceError(
        "rien à payer",
        `la facture ${number} est à total nul : elle s'émet « rien à payer », ` +
          "sans échéance ni moyen de paiement",
      );
    }
    if (claim.dueOn === null) {
      throw new InvalidInvoiceError(
        "date d'échéance",
        `la facture ${number} appelle un paiement et n'a pas d'échéance : ` +
          "seule une facture à total nul s'émet sans échéance, comme « rien à payer »",
      );
    }
    return;
  }
  assertNothingDueShape(number, claim, vat);
}

/**
 * La forme d'une pièce rien à payer — le `CHECK invoice_nothing_due_shape`,
 * relu au chargement. @throws {InvalidInvoiceError}
 */
export function assertNothingDueShape(
  number: string,
  claim: NothingDueClaim,
  vat: InvoiceVatBreakdown,
): void {
  if (!claim.nothingDue) {
    return;
  }
  if (vat.totalCents !== 0) {
    throw new InvalidInvoiceError(
      "rien à payer",
      `la facture ${number} porte ${String(vat.totalCents)} c TTC : « rien à payer » ` +
        "n'est permis qu'à total nul",
    );
  }
  if (claim.dueOn !== null || claim.paymentMeans !== null || claim.prepayment !== null) {
    throw new InvalidInvoiceError(
      "rien à payer",
      `la facture ${number} ne doit rien : elle n'a ni échéance, ni moyen de paiement, ni « déjà payé »`,
    );
  }
}

/** Ce qu'une pièce dit de son règlement, face au drapeau rien à payer. */
export interface NothingDueClaim {
  readonly nothingDue: boolean;
  readonly dueOn: string | null;
  readonly paymentMeans: InvoicePaymentMeans | null;
  readonly prepayment: InvoicePrepayment | null;
}
