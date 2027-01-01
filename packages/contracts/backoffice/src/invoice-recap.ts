/**
 * **Le récapitulatif des pièces émises** sur un mois, pour la comptabilité
 * du back-office (`GET admin/accounting/invoice-recap?month=AAAA-MM`) : qui,
 * quelle période, combien, par quel moyen, et le PDF s'il est rangé.
 * Montants en centimes.
 */

import { z } from "zod";

import type { BillingRhythmKind } from "@lfd/contracts";
import type { IssuedInvoiceKind } from "@lfd/contracts";

/** Le mois d'émission demandé, `AAAA-MM`. */
export const invoiceRecapQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "un mois s'écrit AAAA-MM"),
  /** L'entité émettrice ; absente, toutes les sociétés. */
  legalEntityId: z.string().min(1, "une entité se nomme par son identifiant").optional(),
});
export type InvoiceRecapQuery = z.infer<typeof invoiceRecapQuerySchema>;

/** La plus grande sélection qu'un zip ou un journal accepte : un mois chargé, avec de la marge. */
export const INVOICE_RECAP_SELECTION_MAX = 1000;

const recapIdsSchema = z
  .array(z.string().min(1))
  .min(1, "aucune pièce choisie")
  .max(INVOICE_RECAP_SELECTION_MAX);

/**
 * `GET admin/accounting/invoice-recap/archive?month=AAAA-MM&ids=a,b` — le zip
 * `factures-AAMM.zip` des pièces cochées, chaque PDF sous le nom du récap.
 */
export const invoiceRecapArchiveQuerySchema = z.object({
  month: invoiceRecapQuerySchema.shape.month,
  ids: z
    .string()
    .transform((ids) => ids.split(",").filter((id) => id !== ""))
    .pipe(recapIdsSchema),
});
export type InvoiceRecapArchiveQuery = z.infer<typeof invoiceRecapArchiveQuerySchema>;

/** `POST admin/accounting/invoice-downloads` — « j'ai téléchargé ces PDF ». */
export const recordInvoiceDownloadsPayloadSchema = z.object({ invoiceIds: recapIdsSchema });
export type RecordInvoiceDownloadsPayload = z.infer<typeof recordInvoiceDownloadsPayloadSchema>;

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
 * Le règlement, vu de façon OPTIMISTE (décidé par Hugo le 2026-12-02) : une
 * pièce est réglée sauf signal contraire — carte et virement compris. Le
 * dernier geste du staff (« déclarer impayée », « déclarer payée ») fait foi ;
 * sans geste, un rejet bancaire non résolu sur sa ligne de prélèvement la dit
 * impayée. `not_applicable` : un avoir.
 */
export type InvoiceRecapSettlement = "paid" | "unpaid" | "not_applicable";

/**
 * Pourquoi une pièce est dite impayée : un geste du staff, un rejet bancaire,
 * ou une facture à payer par carte que son lien n'a pas encore réglée — à
 * l'inverse du virement, elle n'est pas tenue pour reçue.
 */
export type InvoiceRecapUnpaidReason = "declared" | "bank_return" | "card_unpaid";

/**
 * Ce qu'un geste déclare. `withdrawn` retire la déclaration d'impayé en
 * vigueur : la facture reprend l'état qu'elle aurait sans elle. Ce n'est pas
 * `paid`, qui l'emporte sur un rejet bancaire.
 */
export const INVOICE_PAYMENT_DECLARATION_STATES = ["unpaid", "paid", "withdrawn"] as const;
export type InvoicePaymentDeclarationState = (typeof INVOICE_PAYMENT_DECLARATION_STATES)[number];

/** Pourquoi le staff déclare une facture impayée. */
export const INVOICE_UNPAID_MOTIVES = [
  "bank_rejection",
  "client_unreachable",
  "delivery_dispute",
  "other",
] as const;
export type InvoiceUnpaidMotive = (typeof INVOICE_UNPAID_MOTIVES)[number];

/** `POST admin/accounting/invoices/:invoiceId/payment-declarations`. */
export const declareInvoicePaymentPayloadSchema = z
  .object({
    state: z.enum(INVOICE_PAYMENT_DECLARATION_STATES),
    /** Absent d'un écran d'avant le motif : la déclaration s'inscrit sans. */
    reason: z.enum(INVOICE_UNPAID_MOTIVES).optional(),
  })
  .refine(({ state, reason }) => reason === undefined || state === "unpaid", {
    path: ["reason"],
    message: "un motif n'accompagne qu'une déclaration d'impayé",
  });
export type DeclareInvoicePaymentPayload = z.infer<typeof declareInvoicePaymentPayloadSchema>;

/** Un geste de l'historique du règlement. */
export interface InvoiceRecapDeclarationView {
  readonly state: InvoicePaymentDeclarationState;
  /** `null` : sans motif, ou un autre geste qu'« impayée ». Absent d'une réponse d'avant ce champ. */
  readonly reason?: InvoiceUnpaidMotive | null;
  /** Prénom et nom de la fiche staff ; `null` si l'annuaire ne la connaît plus. */
  readonly byName: string | null;
  /** ISO. */
  readonly at: string;
}

/** Un téléchargement du PDF par le staff. */
export interface InvoiceRecapDownloadView {
  /** Prénom et nom de la fiche staff ; `null` si l'annuaire ne la connaît plus. */
  readonly byName: string | null;
  /** ISO. */
  readonly at: string;
}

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
  /**
   * Acquittée : payée par carte à la commande, prépayée en entier à son
   * émission. Elle ne se déclare pas impayée (le bloc de la facture le
   * refuse) ; l'écran n'en offre pas le geste. Absent d'une réponse d'avant
   * ce champ (plan `plan-recap-des-factures.md`, § 3).
   */
  readonly acquitted?: boolean;
  /** `null` sauf pour `unpaid`. */
  readonly unpaidReason: InvoiceRecapUnpaidReason | null;
  /** Les gestes « impayée / payée » du staff, le plus récent d'abord. */
  readonly declarations: readonly InvoiceRecapDeclarationView[];
  /**
   * Le nom du PDF au téléchargement : `Enseigne-Raison sociale-MMAA.pdf`, le
   * mois de la période facturée (sinon d'émission), suivi de `-n` quand le
   * client a plusieurs pièces de ce mois (un rythme plus fin que le mensuel,
   * des factures carte) et de `-avoir` pour un avoir.
   */
  readonly fileName: string;
  /** Les téléchargements du PDF par le staff, le plus récent d'abord. */
  readonly downloads: readonly InvoiceRecapDownloadView[];
  /** Vrai : `GET admin/accounting/invoices/:invoiceId/pdf` le sert. */
  readonly documentAvailable: boolean;
}

/** Une entité qui a émis au moins une pièce dans le mois. */
export interface InvoiceRecapEntityView {
  readonly legalEntityId: string;
  /** Le nom figé sur sa pièce la plus récente du mois. */
  readonly name: string;
}

/** Ce qui se répartit : un moyen figé sur les factures, ou les avoirs à part. */
export type InvoiceRecapShareKind = InvoiceRecapPaymentMeans | "credit_note";

/** La part d'un moyen de paiement dans le net du mois. */
export interface InvoiceRecapShareView {
  readonly kind: InvoiceRecapShareKind;
  /** Σ TTC des factures au moyen dit ; négatif pour `credit_note`. Leur somme est le net. */
  readonly totalTtcCents: number;
}

/** Les chiffres du mois entier, pour l'entité demandée : aucun filtre de l'écran n'y touche. */
export interface InvoiceRecapSummaryView {
  readonly invoiceCount: number;
  readonly creditNoteCount: number;
  /** Σ TTC des factures − Σ TTC des avoirs. */
  readonly netTtcCents: number;
  /**
   * Encaissé ou à l'échéance : le net moins l'impayé. Négatif quand une
   * facture impayée a été créditée — elle compte encore en impayé.
   */
  readonly settledTtcCents: number;
  readonly unpaidTtcCents: number;
  readonly unpaidCount: number;
  /** Les moyens présents dans le mois, dans un ordre fixe, les avoirs en dernier. */
  readonly shares: readonly InvoiceRecapShareView[];
}

export interface InvoiceRecapView {
  readonly month: string;
  /** Les entités du mois, toutes, même quand une seule est demandée. Absent d'une réponse d'avant ce champ. */
  readonly entities?: readonly InvoiceRecapEntityView[];
  /** Absent d'une réponse d'avant ce champ. */
  readonly summary?: InvoiceRecapSummaryView;
  /** Dans l'ordre d'émission. */
  readonly rows: readonly InvoiceRecapRowView[];
  /** Σ TTC des factures − Σ TTC des avoirs. */
  readonly netTtcCents: number;
  /** Σ TTC des factures `unpaid`. */
  readonly unpaidTtcCents: number;
}
