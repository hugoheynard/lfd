import type { InvoiceIssuerSettings } from "../entities/invoice-issuer-settings.js";
import type { InvoiceSeller } from "../entities/invoice.types.js";
import { EntityCannotCollectError } from "../errors/accounting-errors.js";
import type { SellerCreditor, SellerIdentity } from "./entity-composition.js";
import { invoiceSellerFactsOf } from "./entity-composition.js";
import type { InvoiceSellerFacts } from "./invoice-request-refusals.js";

/** Le vendeur d'une facture : ce que l'émission juge, et ce que la pièce fige. */
export interface ComposedInvoiceSeller {
  readonly facts: InvoiceSellerFacts;
  readonly seller: InvoiceSeller;
}

/**
 * **Le vendeur composé par l'émission** (`plan-bloc-invoicing.md`, § 3.1) :
 * l'identité de la société et son compte créancier (`legal-entities`), et la
 * facturation de l'entité (`invoice_issuer`). Les mêmes champs que le
 * créancier figé du mandat imprimait sur la facture, et le même refus quand
 * la société ne peut pas encaisser.
 *
 * @throws {EntityCannotCollectError} ICS, IBAN ou adresse du compte absents.
 */
export function composedInvoiceSeller(
  identity: SellerIdentity,
  creditor: SellerCreditor,
  issuer: InvoiceIssuerSettings,
): ComposedInvoiceSeller {
  const { ics, creditorIban, accountAddressLines } = creditor;
  if (
    creditor.missingToCollect.length > 0 ||
    ics === null ||
    creditorIban === null ||
    accountAddressLines === null
  ) {
    throw new EntityCannotCollectError(creditor.missingToCollect);
  }
  return {
    facts: invoiceSellerFactsOf(identity, issuer),
    seller: {
      legalEntityId: identity.id,
      name: identity.name,
      legalForm: identity.legalForm,
      siren: identity.siren,
      vatNumber: identity.vatNumber,
      rcs: identity.rcs,
      shareCapitalCents: identity.shareCapitalCents,
      addressLines: identity.addressLines,
      ics,
      creditorIban,
      creditorBic: creditor.creditorBic,
    },
  };
}
