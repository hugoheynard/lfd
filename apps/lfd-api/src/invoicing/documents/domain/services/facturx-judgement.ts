import type { Invoice } from "../../../invoice/domain/entities/invoice.js";
import { InvoiceXmlInconsistentError } from "../errors/invoice-document-errors.js";
import { facturXArithmeticViolations } from "./facturx-arithmetic.js";
import { admittedVatGapCents } from "./facturx-vat-gap.js";
import { renderFacturXml } from "./facturx-xml.js";

/**
 * Le XML d'une pièce, jugé sous l'écart de TVA qu'elle admet.
 *
 * @param priorCreditNotes les autres avoirs de la même facture, pour un avoir.
 * @throws {InvoiceXmlInconsistentError} une règle arithmétique est enfreinte.
 */
export function judgedFacturXml(invoice: Invoice, priorCreditNotes = 0): string {
  const xml = renderFacturXml(invoice);
  const violations = facturXArithmeticViolations(
    xml,
    admittedVatGapCents(invoice.toState(), priorCreditNotes),
  );
  if (violations.length > 0) {
    throw new InvoiceXmlInconsistentError(invoice.number, violations);
  }
  return xml;
}

/**
 * **Le XML d'une vente à un particulier se juge avant son numéro** : sa TVA est
 * reprise, pas calculée, et un refus au rendu laisserait un numéro pris et une
 * pièce sans PDF. Sans effet sur toute autre pièce, dont la TVA est calculée
 * sur la base.
 *
 * @throws {InvoiceXmlInconsistentError}
 */
export function assertRetailXmlStands(draft: Invoice, priorCreditNotes = 0): void {
  if (admittedVatGapCents(draft.toState()) !== undefined) {
    judgedFacturXml(draft, priorCreditNotes);
  }
}
