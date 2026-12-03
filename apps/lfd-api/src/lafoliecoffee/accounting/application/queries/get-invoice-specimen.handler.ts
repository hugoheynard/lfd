import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceXmlInconsistentError } from "../../../../invoicing/documents/domain/errors/invoice-document-errors.js";
import { InvoiceFontSource } from "../../../../invoicing/documents/domain/ports/invoice-font-source.js";
import { facturXArithmeticViolations } from "../../../../invoicing/documents/domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../../../invoicing/documents/domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../../../invoicing/documents/domain/services/invoice-pdf.js";
import { type InvoiceSpecimenMeans, specimenInvoice } from "../document-specimens/specimen-data.js";
import type { InvoiceDocument } from "../../../../invoicing/documents/application/invoice-document-support.js";
import { GetInvoiceSpecimenQuery } from "./get-invoice-specimen.query.js";

/**
 * **Rend la facture d'exemple** par le rendu même des pièces émises : XML
 * EN 16931, contrôle de son arithmétique, puis `renderInvoicePdf` — sans
 * `InvoiceDocumentRenderer`, qui range et attache, deux gestes qu'un exemple
 * ne fait pas. Sans logo : celui d'une entité est une donnée de l'entité.
 *
 * @throws {InvoiceXmlInconsistentError} le XML ne se recompose pas — un
 * défaut du calcul, que l'exemple montre au lieu de le masquer.
 */

/** Le mot posé en travers de la facture d'exemple. */
const SPECIMEN_WATERMARK = "EXEMPLE";
const SPECIMEN_FILE_NAMES: Readonly<Record<InvoiceSpecimenMeans, string>> = {
  none: "exemple-facture.pdf",
  bank_transfer: "exemple-facture-virement.pdf",
};
@QueryHandler(GetInvoiceSpecimenQuery)
export class GetInvoiceSpecimenHandler implements IQueryHandler<
  GetInvoiceSpecimenQuery,
  InvoiceDocument
> {
  constructor(
    private readonly clock: Clock,
    private readonly fonts: InvoiceFontSource,
  ) {}

  async execute(query: GetInvoiceSpecimenQuery): Promise<InvoiceDocument> {
    const invoice = specimenInvoice(this.clock.now(), query.means);
    const xml = renderFacturXml(invoice);
    const violations = facturXArithmeticViolations(xml);
    if (violations.length > 0) {
      throw new InvoiceXmlInconsistentError(invoice.number, violations);
    }
    const bytes = await renderInvoicePdf({
      invoice,
      xml,
      fonts: await this.fonts.load(),
      logo: null,
      // Un exemple porte un numéro plausible : le filigrane le dit sur chaque page.
      watermark: SPECIMEN_WATERMARK,
    });
    return { bytes, fileName: SPECIMEN_FILE_NAMES[query.means] };
  }
}
