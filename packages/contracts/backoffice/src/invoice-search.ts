import { z } from "zod";

/**
 * La recherche d'une pièce émise depuis l'en-tête : par un morceau de son
 * numéro, OU par son total TTC exact — l'un des deux, jamais les deux.
 */
export const invoiceSearchQuerySchema = z
  .strictObject({
    q: z
      .string()
      .trim()
      .min(2, "au moins 2 caractères")
      .max(100, "100 caractères au plus")
      .optional(),
    totalCents: z.coerce.number().int().nonnegative().optional(),
  })
  .refine((query) => (query.q === undefined) !== (query.totalCents === undefined), {
    message: "`q` ou `totalCents`, l'un des deux",
  });
export type InvoiceSearchQuery = z.infer<typeof invoiceSearchQuerySchema>;

export interface InvoiceSearchHit {
  readonly id: string;
  readonly number: string;
  readonly kind: "invoice" | "credit_note";
  /** L'acheteur, tel qu'il est imprimé sur la pièce. */
  readonly buyerName: string;
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly totalTtcCents: number;
}
