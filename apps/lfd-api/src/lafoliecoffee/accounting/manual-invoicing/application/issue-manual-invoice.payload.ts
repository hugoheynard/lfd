/**
 * **La facture libre** (`POST admin/accounting/manual-invoices`) : la forme
 * de la saisie. Les règles — montants, remises, acheteur, moyen — sont jugées
 * par le domaine, qui nomme chaque refus ; ce schéma ne tient que la forme.
 * Seule l'API le lit tant que l'écran n'existe pas : il passera aux contrats
 * du back-office avec lui.
 */

import { z } from "zod";

const isoDay = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ");

/** Ce qu'une saisie accepte d'un coup : des lignes en nombre, avec de la marge. */
export const MANUAL_INVOICE_LINES_MAX = 200;
export const MANUAL_INVOICE_FEES_MAX = 20;
const TEXT_MAX = 300;
const ADDRESS_LINES_MAX = 6;

/** Une remise : un pourcentage en points de base (500 = 5 %), ou un montant entier. */
export const manualAmountPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percent"), basisPoints: z.number().int() }),
  z.object({ kind: z.literal("amount"), value: z.number().int() }),
]);
export type ManualAmountPayload = z.infer<typeof manualAmountPayloadSchema>;

/** Une ligne : un article choisi (facultatif) la pré-remplit, la ligne fait foi. */
export const manualLinePayloadSchema = z.object({
  articleId: z.string().min(1).optional(),
  label: z.string().max(TEXT_MAX),
  unitCode: z.enum(["H87", "KGM"]).optional(),
  quantityThousandths: z.number().int(),
  unitPriceMillicents: z.number().int(),
  vatRate: z.number(),
  discount: manualAmountPayloadSchema.optional(),
});
export type ManualLinePayload = z.infer<typeof manualLinePayloadSchema>;

export const manualEntryPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("line"), line: manualLinePayloadSchema }),
  z.object({
    kind: z.literal("group"),
    heading: z.string().max(TEXT_MAX),
    lines: z.array(manualLinePayloadSchema).max(MANUAL_INVOICE_LINES_MAX),
    discount: manualAmountPayloadSchema.optional(),
  }),
]);
export type ManualEntryPayload = z.infer<typeof manualEntryPayloadSchema>;

/** Un acheteur saisi sur place : un pro hors annuaire, ou un particulier. */
export const oneOffBuyerPayloadSchema = z.object({
  kind: z.enum(["business", "person"]),
  name: z.string().max(TEXT_MAX),
  legalForm: z.string().max(TEXT_MAX).optional(),
  siren: z.string().max(TEXT_MAX).optional(),
  vatNumber: z.string().max(TEXT_MAX).optional(),
  addressLines: z.array(z.string().max(TEXT_MAX)).max(ADDRESS_LINES_MAX),
  /** ISO 3166-1 alpha-2. */
  countryCode: z.string().max(2),
  /** `common` : « clients divers » ; `own` : un code à lui, proposé depuis son nom. */
  ledgerChoice: z.enum(["common", "own"]),
});
export type OneOffBuyerPayload = z.infer<typeof oneOffBuyerPayloadSchema>;

export const manualInvoiceBuyerPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("company"), companyId: z.string().min(1) }),
  z.object({ kind: z.literal("one_off"), buyer: oneOffBuyerPayloadSchema }),
]);
export type ManualInvoiceBuyerPayload = z.infer<typeof manualInvoiceBuyerPayloadSchema>;

/**
 * Le moyen : virement (échéance saisie, sinon le délai de l'entité), au
 * compte (au virement seulement), ou offerte. Le lien viendra à part.
 */
export const manualPaymentPayloadSchema = z.discriminatedUnion("choice", [
  z.object({ choice: z.literal("transfer"), dueOn: isoDay().optional() }),
  z.object({ choice: z.literal("on_account") }),
  z.object({ choice: z.literal("offered") }),
]);
export type ManualPaymentPayload = z.infer<typeof manualPaymentPayloadSchema>;

/** `POST admin/accounting/manual-invoices` — émettre une facture libre. */
export const issueManualInvoicePayloadSchema = z.object({
  legalEntityId: z.string().min(1),
  activityId: z.string().min(1),
  buyer: manualInvoiceBuyerPayloadSchema,
  /** La date de livraison (biens), obligatoire ; le premier jour d'une période. */
  deliveredOn: isoDay(),
  /** Le dernier jour d'une livraison sur plusieurs jours ; absent, un seul jour. */
  deliveredUntil: isoDay().optional(),
  /** L'adresse de livraison, si elle diffère de celle de facturation. */
  deliveryAddressLines: z.array(z.string().max(TEXT_MAX)).max(ADDRESS_LINES_MAX).optional(),
  payment: manualPaymentPayloadSchema,
  entries: z.array(manualEntryPayloadSchema).min(1).max(MANUAL_INVOICE_LINES_MAX),
  documentDiscount: manualAmountPayloadSchema.optional(),
  deliveryCents: z.number().int().optional(),
  fees: z
    .array(
      z.object({
        label: z.string().max(TEXT_MAX),
        amountCents: z.number().int(),
        vatRate: z.number().optional(),
      }),
    )
    .max(MANUAL_INVOICE_FEES_MAX)
    .optional(),
});
export type IssueManualInvoicePayload = z.infer<typeof issueManualInvoicePayloadSchema>;
