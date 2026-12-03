import type { IssuerSettingsRecord } from "../readings/issuer-settings.js";
import { InvoiceIssuerSettings } from "../../issuer/domain/entities/invoice-issuer-settings.js";

/**
 * Les réglages lus par `IssuerSettings`, rebâtis pour être lus par leurs
 * getters (préfixe, conditions, gel). Ses valeurs revalident : une ligne
 * illisible se voit ici, jamais une fiche à moitié juste.
 */
export function issuerSettingsOfRecord(record: IssuerSettingsRecord): InvoiceIssuerSettings {
  return InvoiceIssuerSettings.reconstitute(record);
}
