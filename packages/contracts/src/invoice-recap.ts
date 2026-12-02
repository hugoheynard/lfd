/**
 * **Le récapitulatif des pièces émises** sur un mois, pour la comptabilité
 * du back-office (`GET admin/accounting/invoice-recap?month=AAAA-MM`) : qui,
 * quelle période, combien, par quel moyen, et le PDF s'il est rangé.
 * Montants en centimes.
 */

import { z } from "zod";

import type { BillingRhythmKind } from "./legal-entity.js";
import type { IssuedInvoiceKind } from "./issued-invoices.js";

/** Le mois d'émission demandé, `AAAA-MM`. */
export const invoiceRecapQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "un mois s'écrit AAAA-MM"),
});
export type InvoiceRecapQuery = z.infer<typeof invoiceRecapQuerySchema>;

/**
 * Le moyen de paiement figé à l'émission. `none` : aucun moyen figé — un
 * avoir, ou une facture émise sans mandat unique (elle se règle comme un
 * prélèvement, le lot la nomme).
 */
export type InvoiceRecapPaymentMeans = "sepa_debit" | "card" | "bank_transfer" | "none";

/** La période qu'un rythme clôt dans le cycle : « du 1er au 30 novembre 2026 ». */
export interface InvoiceRecapCyclePeriodView {
  readonly mode: BillingRhythmKind;
  readonly label: string;
}

/**
 * Le cycle de prélèvement qui encaisse la facture. Une clôture mutualisée
 * (plusieurs rythmes clos le même jour, un seul lot) dit une période par
 * rythme.
 */
export interface InvoiceRecapCycleView {
  /** `PRL-<AAMMJJ>-<rythmes>`, le code de l'écran « Procédure de prélèvement ». */
  readonly code: string;
  readonly periods: readonly InvoiceRecapCyclePeriodView[];
  /** `AAAA-MM-JJ` — l'échéance du lot ; `null` pour un lot d'avant les avis. */
  readonly collectionDay: string | null;
}

/**
 * Le règlement, vu de façon OPTIMISTE : une pièce est réglée sauf signal
 * contraire. `unpaid` : un rejet bancaire non résolu sur sa ligne de
 * prélèvement, ou un virement échu non reçu. `awaiting` : un virement pas
 * encore échu, pas encore reçu. `not_applicable` : un avoir.
 */
export type InvoiceRecapSettlement = "paid" | "awaiting" | "unpaid" | "not_applicable";

/** Pourquoi une pièce est dite impayée. */
export type InvoiceRecapUnpaidReason = "bank_return" | "transfer_overdue";

export interface InvoiceRecapRowView {
  readonly invoiceId: string;
  readonly number: string;
  readonly kind: IssuedInvoiceKind;
  /** L'enseigne du client aujourd'hui ; `null` quand elle n'est pas renseignée. */
  readonly clientName: string | null;
  /** La raison sociale figée sur la pièce, avec sa forme juridique. */
  readonly legalName: string;
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  /** « du 1er au 30 septembre 2026 » ; `null` hors facture de période (une facture carte). */
  readonly periodLabel: string | null;
  readonly totalTtcCents: number;
  readonly paymentMeans: InvoiceRecapPaymentMeans;
  /** `null` : aucun lot de prélèvement vivant ne la porte. */
  readonly cycle: InvoiceRecapCycleView | null;
  readonly settlement: InvoiceRecapSettlement;
  /** `null` sauf pour `unpaid`. */
  readonly unpaidReason: InvoiceRecapUnpaidReason | null;
  /** Vrai : `GET admin/accounting/invoices/:invoiceId/pdf` le sert. */
  readonly documentAvailable: boolean;
}

export interface InvoiceRecapView {
  readonly month: string;
  /** Dans l'ordre d'émission. */
  readonly rows: readonly InvoiceRecapRowView[];
  /** Σ TTC des factures − Σ TTC des avoirs. */
  readonly netTtcCents: number;
  /** Σ TTC des factures `unpaid`. */
  readonly unpaidTtcCents: number;
}
