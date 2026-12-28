import { instantToLocal } from "@lfd/contracts";

import { CSV_BOM, CSV_SEPARATOR, csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";
import { mentionLabel, purchaseStateLabel, ticketStateLabel } from "./fiscal-export-labels.js";
import type { FiscalSale } from "./fiscal-sale.js";

/** L'en-tête de l'export fiscal de la billetterie, une colonne par fait du § 6.5. */
export const FISCAL_EXPORT_HEADERS = [
  "Exploitant",
  "Événement",
  "Séance d'origine",
  "Séance finale",
  "Lieu",
  "Tarif",
  "Mention",
  "Prix TTC",
  "Taux TVA",
  "Code du billet",
  "Commande",
  "État de la commande",
  "État du billet",
  "Remboursement décidé",
  "Émis le",
  "Annulé le",
] as const;

/**
 * **L'export fiscal** en CSV, dans la forme des fichiers de La Folie Coffee
 * (`;`, virgule décimale, UTF-8 avec BOM, CRLF, tout cité — `platform/csv`) :
 * le cabinet ouvre les deux de la même façon. Les dates sont à l'heure de
 * Paris. Aucune vente rend l'en-tête seul. Le fichier recopie, il ne calcule
 * rien ; une valeur qu'il ne sait pas dire refuse le fichier entier.
 */
export function fiscalExportCsv(sales: readonly FiscalSale[]): string {
  const rows = [FISCAL_EXPORT_HEADERS.map(csvQuoted).join(CSV_SEPARATOR), ...sales.map(saleRow)];
  return CSV_BOM + rows.join("\r\n") + "\r\n";
}

function saleRow(sale: FiscalSale): string {
  const code = sale.originTicketCode;
  return [
    csvQuoted(sale.legalEntityName),
    csvQuoted(sale.eventTitle),
    csvQuoted(parisMoment(sale.originStartsAt)),
    csvQuoted(parisMoment(sale.finalStartsAt)),
    csvQuoted(sale.finalVenueName ?? ""),
    csvQuoted(sale.ticketTypeName),
    csvQuoted(mentionLabel(sale.mention, code)),
    csvEuros(sale.priceCents),
    sale.vatRatePercent === null ? "" : frenchRate(sale.vatRatePercent),
    csvQuoted(code),
    csvQuoted(sale.purchaseId ?? ""),
    csvQuoted(purchaseStateLabel(sale.purchaseState, code)),
    csvQuoted(ticketStateLabel(sale.finalState, sale.finalCancellationReason, code)),
    sale.refundDecidedCents === 0 ? "" : csvEuros(sale.refundDecidedCents),
    csvQuoted(parisMoment(sale.issuedAt)),
    csvQuoted(sale.finalCancelledAt === null ? "" : parisMoment(sale.finalCancelledAt)),
  ].join(CSV_SEPARATOR);
}

/** `5.5` → `5,5` : le tableur le lit comme un nombre. */
function frenchRate(percent: number): string {
  return String(percent).replace(".", ",");
}

/** `02/12/2026 21:00`, à l'heure de Paris. */
function parisMoment(instant: Date): string {
  const { day, time } = instantToLocal(instant);
  const [year = "", month = "", date = ""] = day.split("-");
  return `${date}/${month}/${year} ${time}`;
}
