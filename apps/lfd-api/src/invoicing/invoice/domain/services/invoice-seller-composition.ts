import type { InvoiceIssuerSettings } from "../../../issuer/domain/entities/invoice-issuer-settings.js";
import type { InvoiceSeller } from "../entities/invoice.types.js";
import { EntityCannotCollectError } from "../../../issuer/domain/errors/issuer-errors.js";
import type { InvoiceSellerFacts } from "./invoice-request-refusals.js";

/**
 * L'identité de la société, telle que la composition la lit — la forme de
 * `PrintableIdentityView`, que le canal `legal-entities` publie.
 */
export interface SellerIdentity {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly addressLines: readonly string[];
  readonly archived: boolean;
}

/**
 * Le compte créancier de la société, tel que la composition le lit — la forme
 * de `CreditorAccountView`, que le canal `legal-entities` publie.
 */
export interface SellerCreditor {
  readonly ics: string | null;
  readonly creditorIban: string | null;
  readonly creditorBic: string | null;
  readonly accountHolder: string | null;
  readonly accountAddressLines: readonly string[] | null;
  /** Vide quand la société peut encaisser ; l'archivage compris. */
  readonly missingToCollect: readonly string[];
}

/**
 * Le vendeur tel que `invoiceIssuanceBlockers` le juge — l'identité de la
 * société et la facturation de l'entité, copiées à plat.
 */
export function invoiceSellerFactsOf(
  identity: Pick<SellerIdentity, "id" | "name" | "legalForm" | "rcs" | "vatNumber" | "archived">,
  issuer: InvoiceIssuerSettings,
): InvoiceSellerFacts {
  return {
    legalEntityId: identity.id,
    name: identity.name,
    legalForm: identity.legalForm,
    rcs: identity.rcs,
    vatNumber: identity.vatNumber,
    archived: identity.archived,
    paymentTerms: issuer.paymentTerms,
    invoicePrefix: issuer.invoicePrefix?.value ?? null,
  };
}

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
