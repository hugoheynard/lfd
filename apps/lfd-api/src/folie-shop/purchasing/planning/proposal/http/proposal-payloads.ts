import { z } from "zod";

/** Une commande porte deux cents lignes au plus (§ 4.3). */
const SKUS_MAX = 200;

export const proposalQuerySchema = z.strictObject({ seasonId: z.string().min(1).optional() });
export type ProposalQuery = z.infer<typeof proposalQuerySchema>;

export const draftProposalSchema = z.strictObject({
  /** `null` : les permanents. */
  seasonId: z.string().min(1).nullable(),
  supplierId: z.string().min(1),
  warehouseId: z.string().min(1),
  skus: z.array(z.string().min(1)).min(1).max(SKUS_MAX),
});
export type DraftProposalBody = z.infer<typeof draftProposalSchema>;
