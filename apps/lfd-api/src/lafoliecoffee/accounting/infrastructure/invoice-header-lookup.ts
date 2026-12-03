import type { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import type { InvoiceHeader } from "../../../invoicing/channels/readings/invoice-record.js";
import { UnreadableInvoiceError } from "../../../invoicing/invoice/domain/errors/invoice-errors.js";

/**
 * **Les têtes de pièces que l'application tient par identifiant** dans ses
 * propres tables (une ligne de lot, un dépôt, une issue de clôture), lues au
 * canal de la facture en un lot. Une pièce citée et introuvable est une
 * pièce illisible — une clé étrangère la tient en base : jamais un numéro
 * deviné.
 */
export async function invoiceHeaderLookup(
  headers: InvoiceHeaders,
  invoiceIds: readonly string[],
): Promise<(invoiceId: string) => InvoiceHeader> {
  const byId = new Map((await headers.byIds(invoiceIds)).map((header) => [header.id, header]));
  return (invoiceId) => {
    const header = byId.get(invoiceId);
    if (header === undefined) {
      throw new UnreadableInvoiceError(invoiceId, "pièce citée introuvable");
    }
    return header;
  };
}
