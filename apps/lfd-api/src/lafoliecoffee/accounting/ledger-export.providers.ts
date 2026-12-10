import type { Provider } from "@nestjs/common";

import { ExportLedgerHandler } from "./application/queries/export-ledger.handler.js";

/**
 * L'export comptable du mois (journal VE3). Ses deux lectures viennent des
 * canaux d'`invoicing` et de `legal-entities`, globaux : seul le handler
 * s'enregistre ici, à part du module, qui dépasse déjà la taille d'un fichier.
 */
export const LEDGER_EXPORT_PROVIDERS: readonly Provider[] = [ExportLedgerHandler];
