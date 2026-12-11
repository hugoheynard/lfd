import { z } from "zod";

import { INVOICE_BUYER_KINDS } from "../domain/entities/invoice.types.js";

/*
 * La RELECTURE des colonnes JSON de la facture émise — le miroir de
 * `invoice-json.ts` et `invoice-parties-json.ts`.
 * Une forme inconnue est refusée (`UnreadableInvoiceError`) plutôt que
 * rendue à moitié.
 */

const cents = z.number().int();

/** Le vendeur ENTIER, tel que `sellerJson` l'écrit — la vue de l'arrêté en omet une part. */
export const invoiceSellerSchema = z.object({
  legalEntityId: z.string(),
  name: z.string(),
  legalForm: z.string(),
  siren: z.string(),
  vatNumber: z.string(),
  rcs: z.string(),
  shareCapitalCents: cents,
  addressLines: z.array(z.string()),
  ics: z.string(),
  creditorIban: z.string(),
  creditorBic: z.string().nullable(),
});

export const invoiceBuyerSchema = z.object({
  companyId: z.string(),
  name: z.string(),
  legalForm: z.string(),
  siret: z.string(),
  siren: z.string(),
  vatNumber: z.string(),
  billingAddressLines: z.array(z.string()),
});

/** La sorte d'acheteur (`invoice.buyer_kind`) ; une valeur inconnue est illisible. */
export const invoiceBuyerKindSchema = z.enum(INVOICE_BUYER_KINDS);

/** `label` : le libellé figé d'une remise de promotion. */
const part = z.object({ key: z.string(), amountCents: cents, label: z.string().optional() });

/** La ventilation par taux — le miroir de `vatBreakdownJson`. */
export const vatBreakdownSchema = z.object({
  categories: z.array(
    z.object({
      rate: z.number(),
      goodsHtCents: cents,
      allowances: z.array(part),
      charges: z.array(part),
      taxableBaseCents: cents,
      vatCents: cents,
    }),
  ),
  goodsHtCents: cents,
  allowancesCents: cents,
  chargesCents: cents,
  taxableBaseCents: cents,
  vatCents: cents,
  totalCents: cents,
});

export const invoiceMentionsSchema = z.object({
  latePenaltyRateBasisPoints: z.number().int(),
  recoveryIndemnityCents: cents,
  earlyPaymentDiscount: z.string(),
  operationCategory: z.literal("goods"),
  vatOnDebits: z.literal(false),
});

export const addressLinesSchema = z.array(z.string());

export const invoiceTypeSchema = z.enum(["380", "381"]);

export const invoicePaymentMeansSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("59"), mandateReference: z.string() }),
  z.object({ code: z.literal("48") }),
  z.object({ code: z.literal("58") }),
]);
