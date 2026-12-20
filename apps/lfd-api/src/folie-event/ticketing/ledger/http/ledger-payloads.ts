import type {
  GenerateFolieEventLedgerExportPayload,
  OpenFolieEventBusinessLedgerAccountPayload,
  SetFolieEventLedgerSettingsPayload,
} from "../application/ledger.views.js";
import { z } from "zod";

import { idFilter } from "../../../../platform/shared/http/query-filters.js";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
const rateAccounts = z.array(z.strictObject({ ratePercent: z.number(), account: z.string() }));

export const setLedgerSettingsSchema = z.strictObject({
  journalCode: z.string(),
  personAccount: z.string(),
  businessAccount: z.string(),
  salesAccounts: rateAccounts,
  vatAccounts: rateAccounts,
}) satisfies z.ZodType<SetFolieEventLedgerSettingsPayload>;
export type SetLedgerSettingsBody = z.infer<typeof setLedgerSettingsSchema>;

export const openBusinessAccountSchema = z.strictObject({
  code: z.string(),
}) satisfies z.ZodType<OpenFolieEventBusinessLedgerAccountPayload>;
export type OpenBusinessAccountBody = z.infer<typeof openBusinessAccountSchema>;

export const generateJournalExportSchema = z.strictObject({
  legalEntityId: z.string().min(1),
}) satisfies z.ZodType<GenerateFolieEventLedgerExportPayload>;
export type GenerateJournalExportBody = z.infer<typeof generateJournalExportSchema>;

export const businessAccountsQuerySchema = z.strictObject({ legalEntityId: idFilter });
export type BusinessAccountsFilters = z.infer<typeof businessAccountsQuerySchema>;
