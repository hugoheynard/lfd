import type { ManualInvoiceSettingsPayload } from "@lfd/backoffice-contracts";

/**
 * Régler la facture libre d'une société. Idempotent par nature : poser les
 * mêmes valeurs une seconde fois ne change rien et ne journalise rien.
 */
export class SaveManualInvoiceSettingsCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payload: ManualInvoiceSettingsPayload,
    readonly staffId: string,
  ) {}
}
