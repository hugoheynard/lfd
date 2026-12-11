import type { ManualInvoiceSettings } from "../value-objects/manual-invoice-settings.js";

/** Les réglages de la facture libre d'une société, en lecture. */
export abstract class ManualInvoiceSettingsReader {
  /** Ceux de la société ; ses défauts (`defaultManualInvoiceSettings`) si elle n'a rien réglé. */
  abstract of(legalEntityId: string): Promise<ManualInvoiceSettings>;
}

/** Les réglages, en écriture : un CRUD, la dernière écriture fait foi. */
export abstract class ManualInvoiceSettingsRepository {
  abstract save(
    settings: ManualInvoiceSettings,
    by: { readonly staffId: string; readonly at: Date },
  ): Promise<void>;
}
