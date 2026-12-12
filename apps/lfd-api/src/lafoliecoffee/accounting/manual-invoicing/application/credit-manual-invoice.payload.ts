/**
 * **L'avoir d'une facture libre**
 * (`POST admin/accounting/manual-invoices/:invoiceId/credit-notes`) : la
 * forme de la saisie — un montant TTC en centimes, ou l'avoir total, et le
 * motif imprimé. Le montant, le reste et le motif sont jugés par le domaine,
 * qui nomme chaque refus ; ce schéma ne tient que la forme.
 */

import { z } from "zod";

const REASON_MAX = 300;

export const creditManualInvoicePayloadSchema = z.union([
  z.object({ amountCents: z.number().int(), reason: z.string().max(REASON_MAX) }).strict(),
  z.object({ total: z.literal(true), reason: z.string().max(REASON_MAX) }).strict(),
]);
export type CreditManualInvoicePayload = z.infer<typeof creditManualInvoicePayloadSchema>;
