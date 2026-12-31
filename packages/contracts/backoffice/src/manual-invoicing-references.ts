/**
 * **Le référentiel de la facture libre**
 * (`documentation/comptabilite/facturation/plan-facture-libre.md`, § 2.6 ter,
 * § 2.8) : les activités et leurs comptes de produit datés (Finance), les
 * articles, et les réglages de la facture libre par société émettrice. Les
 * règles — formes des comptes et des codes, date d'effet — sont jugées par
 * l'API, qui nomme chaque refus ; ces schémas ne tiennent que la forme.
 */

import { z } from "zod";

const isoDay = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ");
const TEXT_MAX = 300;
const CODE_MAX = 64;

/** `POST admin/accounting/activities` — ouvrir une activité. */
export const createAccountingActivityPayloadSchema = z.object({
  name: z.string().max(TEXT_MAX),
});
export type CreateAccountingActivityPayload = z.infer<typeof createAccountingActivityPayloadSchema>;

/**
 * `POST admin/accounting/activities/:activityId/accounts` — une version du
 * compte de produit d'un taux, en vigueur à partir d'un jour : aujourd'hui
 * (heure de Paris) au plus tôt, jamais antidatée.
 */
export const addActivityAccountPayloadSchema = z.object({
  ratePercent: z.number(),
  account: z.string().max(CODE_MAX),
  effectiveFrom: isoDay(),
});
export type AddActivityAccountPayload = z.infer<typeof addActivityAccountPayloadSchema>;

/** Une version du compte de produit d'un taux. */
export interface ActivityAccountView {
  readonly ratePercent: number;
  readonly effectiveFrom: string;
  readonly account: string;
}

/** Une activité et toutes ses versions, des plus anciennes aux plus récentes. */
export interface AccountingActivityView {
  readonly id: string;
  readonly name: string;
  readonly accounts: readonly ActivityAccountView[];
}

export interface AccountingActivitiesView {
  readonly activities: readonly AccountingActivityView[];
}

/** Ce qu'un article porte, hors son code. */
const articleBodyShape = {
  label: z.string().max(TEXT_MAX),
  unitCode: z.enum(["H87", "KGM"]),
  defaultUnitPriceMillicents: z.number().int(),
  vatRatePercent: z.number(),
  activityId: z.string().min(1),
};

/** `POST admin/accounting/manual-invoice-articles` — créer un article. */
export const createManualInvoiceArticlePayloadSchema = z.object({
  code: z.string().max(CODE_MAX),
  ...articleBodyShape,
});
export type CreateManualInvoiceArticlePayload = z.infer<
  typeof createManualInvoiceArticlePayloadSchema
>;

/** `PUT admin/accounting/manual-invoice-articles/:articleId` — modifier ; le code ne change pas. */
export const reviseManualInvoiceArticlePayloadSchema = z.object(articleBodyShape);
export type ReviseManualInvoiceArticlePayload = z.infer<
  typeof reviseManualInvoiceArticlePayloadSchema
>;

/** `GET admin/accounting/manual-invoice-articles` — `archived=true` montre aussi les archivés. */
export const manualInvoiceArticlesQuerySchema = z.object({
  archived: z.enum(["true", "false"]).optional(),
});
export type ManualInvoiceArticlesQuery = z.infer<typeof manualInvoiceArticlesQuerySchema>;

export interface ManualInvoiceArticleView {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly unitCode: "H87" | "KGM";
  readonly defaultUnitPriceMillicents: number;
  readonly vatRatePercent: number;
  readonly activityId: string;
  /** `null` : proposé à la saisie. */
  readonly archivedAt: string | null;
}

export interface ManualInvoiceArticlesView {
  readonly articles: readonly ManualInvoiceArticleView[];
}

/** Les moyens qu'une facture libre propose par défaut. */
export const MANUAL_PAYMENT_CHOICE_VALUES = ["transfer", "link", "on_account", "offered"] as const;

/**
 * L'envoi des factures libres d'une société : à l'émission (`automatic`), ou
 * au bouton « Envoyer la facture » (`manual`, le défaut).
 */
export const MANUAL_NOTICE_SENDING_VALUES = ["automatic", "manual"] as const;
export type ManualNoticeSending = (typeof MANUAL_NOTICE_SENDING_VALUES)[number];

/**
 * `PUT admin/accounting/manual-invoice-settings/:legalEntityId` — les
 * défauts de la saisie pour une société. `sundryCustomersLedgerCode` : le
 * code du compte « clients divers » (`C…`), `null` tant qu'il n'est pas donné.
 */
export const manualInvoiceSettingsPayloadSchema = z.object({
  paymentDueDays: z.number().int(),
  defaultPaymentChoice: z.enum(MANUAL_PAYMENT_CHOICE_VALUES),
  quoteValidityDays: z.number().int(),
  sundryCustomersLedgerCode: z.string().max(CODE_MAX).nullable(),
  /** Absent (un écran d'avant l'envoi) : le réglage en place est gardé. */
  noticeSending: z.enum(MANUAL_NOTICE_SENDING_VALUES).optional(),
  /** « Au compte » ouvert aux clients prélevés. Absent : le réglage en place est gardé. */
  directDebitOpen: z.boolean().optional(),
});
export type ManualInvoiceSettingsPayload = z.infer<typeof manualInvoiceSettingsPayloadSchema>;

export interface ManualInvoiceSettingsView extends ManualInvoiceSettingsPayload {
  readonly legalEntityId: string;
  readonly noticeSending: ManualNoticeSending;
  readonly directDebitOpen: boolean;
}
