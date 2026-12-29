/**
 * **Le devis libre** (`documentation/comptabilite/facturation/plan-facture-libre.md`,
 * § 2.6, § 2.12 decies) : la saisie d'un devis — celle de la facture libre,
 * plus sa validité —, ses gestes et ce que l'écran en lit. Les règles —
 * états, validité, montants — sont jugées par l'API, qui nomme chaque refus ;
 * ces schémas ne tiennent que la forme.
 */

import { z } from "zod";

import {
  manualCalculationShape,
  manualInvoiceBuyerPayloadSchema,
  type ManualInvoiceBuyerPayload,
  type ManualInvoiceCalculationView,
  type ManualInvoiceNoticeView,
  type ManualInvoiceSummaryView,
} from "./manual-invoices.js";

const isoDay = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ");

const TEXT_MAX = 300;
const ADDRESS_LINES_MAX = 6;

/**
 * Le moyen annoncé par un devis : virement, au compte (au virement
 * seulement) ou offert. Pas d'échéance : elle se calcule le jour où le
 * devis est facturé, au délai de l'entité.
 */
export const manualQuotePaymentPayloadSchema = z.discriminatedUnion("choice", [
  z.object({ choice: z.literal("transfer") }),
  z.object({ choice: z.literal("on_account") }),
  z.object({ choice: z.literal("offered") }),
]);
export type ManualQuotePaymentPayload = z.infer<typeof manualQuotePaymentPayloadSchema>;

/**
 * `POST admin/accounting/manual-quotes` (créer un brouillon) et
 * `PUT admin/accounting/manual-quotes/:quoteId` (le modifier) — la saisie
 * de la facture libre, plus la validité ; absente, celle de l'entité.
 */
export const manualQuotePayloadSchema = z.object({
  legalEntityId: z.string().min(1),
  buyer: manualInvoiceBuyerPayloadSchema,
  /** La date de livraison annoncée ; le premier jour d'une période. */
  deliveredOn: isoDay(),
  deliveredUntil: isoDay().optional(),
  deliveryAddressLines: z.array(z.string().max(TEXT_MAX)).max(ADDRESS_LINES_MAX).optional(),
  payment: manualQuotePaymentPayloadSchema,
  /** Le dernier jour où le devis vaut ; absent, le délai réglé sur l'entité. */
  validUntil: isoDay().optional(),
  ...manualCalculationShape,
});
export type ManualQuotePayload = z.infer<typeof manualQuotePayloadSchema>;

/**
 * `POST admin/accounting/manual-quotes/:quoteId/invoice` — le choix comptable
 * de la facture, fait au moment de transformer le devis. Sans corps ou sans
 * activité : celle que le devis porte.
 */
export const invoiceManualQuotePayloadSchema = z
  .object({ activityId: z.string().min(1).optional() })
  .nullish();
export type InvoiceManualQuotePayload = z.infer<typeof invoiceManualQuotePayloadSchema>;

/** Le champ multipart de `PUT admin/accounting/manual-quotes/:quoteId/signed`. */
export const SIGNED_MANUAL_QUOTE_FIELD = "file";

/** `POST admin/accounting/manual-quotes/:quoteId/decline` — le motif du refus du client. */
export const declineManualQuotePayloadSchema = z.object({
  reason: z.string().max(TEXT_MAX),
});
export type DeclineManualQuotePayload = z.infer<typeof declineManualQuotePayloadSchema>;

/**
 * L'état d'un devis tel que l'écran le lit : `expired` se juge à la lecture
 * (un devis envoyé dont la validité est passée), il n'est jamais écrit.
 */
export const MANUAL_QUOTE_STATES = ["draft", "sent", "invoiced", "declined", "expired"] as const;
export type ManualQuoteState = (typeof MANUAL_QUOTE_STATES)[number];

/** `GET admin/accounting/manual-quotes` — les filtres, tous facultatifs. */
export const manualQuotesQuerySchema = z.object({
  legalEntityId: z.string().min(1).optional(),
  state: z.enum(MANUAL_QUOTE_STATES).optional(),
});
export type ManualQuotesQuery = z.infer<typeof manualQuotesQuerySchema>;

/** Un devis dans la liste. */
export interface ManualQuoteSummaryView {
  readonly id: string;
  /** `DV-<préfixe>-<année>-<rang>`. */
  readonly number: string;
  readonly state: ManualQuoteState;
  readonly legalEntity: { readonly id: string; readonly name: string | null };
  /** Le jour (Paris) où le brouillon a été créé. */
  readonly createdOn: string;
  /** Le dernier jour où il vaut. */
  readonly validUntil: string;
  /** L'id d'un client, ou celui d'un acheteur ponctuel. */
  readonly buyerId: string;
  readonly buyerName: string;
  readonly buyerKind: ManualInvoiceSummaryView["buyerKind"];
  readonly activity: { readonly id: string; readonly name: string | null };
  readonly totalHtCents: number;
  readonly totalTtcCents: number;
  /** La facture émise de ce devis ; `null` tant qu'il n'est pas facturé. */
  readonly invoice: { readonly id: string; readonly number: string | null } | null;
}

export interface ManualQuotesView {
  readonly quotes: readonly ManualQuoteSummaryView[];
}

/** Un devis, sa saisie (pour la modifier ou la dupliquer) et ses montants figés. */
export interface ManualQuoteDetailView extends ManualQuoteSummaryView {
  /**
   * La saisie telle qu'elle est gardée : l'acheteur y est toujours un client
   * ou un ponctuel existant — un nouveau ponctuel est créé avec le devis.
   */
  readonly payload: ManualQuotePayload & {
    readonly buyer: Exclude<ManualInvoiceBuyerPayload, { kind: "one_off" }>;
    readonly validUntil: string;
  };
  readonly deliveryPeriod: { readonly start: string; readonly end: string };
  /** Les montants figés : ceux que la facture recopiera. */
  readonly calculation: ManualInvoiceCalculationView;
  /** ISO 8601 ; `null` tant qu'il est brouillon. */
  readonly sentAt: string | null;
  /** Le motif du refus du client ; `null` hors `declined`. */
  readonly declineReason: string | null;
  /** Le devis d'où celui-ci a été dupliqué ; `null` sinon. */
  readonly duplicatedFrom: { readonly id: string; readonly number: string } | null;
  /** L'exemplaire signé par le client ; `null` tant qu'aucun n'est joint. */
  readonly signed: { readonly fileName: string; readonly receivedAt: string } | null;
  /** L'e-mail « Votre devis » ; `null` tant qu'il est brouillon. */
  readonly notice: ManualInvoiceNoticeView | null;
}

/** Ce que rend un geste qui crée : le devis créé, ou la facture émise. */
export interface ManualQuoteCreatedView {
  readonly id: string;
}
