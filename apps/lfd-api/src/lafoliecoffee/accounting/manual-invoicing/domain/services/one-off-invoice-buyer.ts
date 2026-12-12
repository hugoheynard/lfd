import type {
  InvoiceBuyer,
  InvoiceBuyerKind,
} from "../../../../../invoicing/channels/body/index.js";
import type { OneOffBuyerState } from "../entities/one-off-buyer.js";

/** La sorte d'acheteur que la facture fige pour un acheteur ponctuel (`invoice.buyer_kind`). */
export function invoiceBuyerKindOf(buyer: OneOffBuyerState): InvoiceBuyerKind {
  return buyer.kind === "business" ? "one_off_business" : "one_off_person";
}

/**
 * **L'acheteur figé d'une facture à un ponctuel** (`plan-facture-libre.md`,
 * § 2.3) : son identifiant est le payeur opaque de la pièce. Le pays, saisi
 * en champ, s'imprime en dernière ligne d'adresse : c'est là que le Factur-X
 * le relit (`addressCountryCode`), comme pour une société de l'annuaire — un
 * pays saisi est donc exactement un pays émis. Un particulier n'a ni SIREN,
 * ni TVA, ni forme : ces champs restent vides, et l'émission ne les exige pas
 * de lui.
 */
export function oneOffInvoiceBuyer(buyer: OneOffBuyerState): InvoiceBuyer {
  return {
    companyId: buyer.id,
    name: buyer.name,
    legalForm: buyer.legalForm ?? "",
    siret: "",
    siren: buyer.siren ?? "",
    vatNumber: buyer.vatNumber ?? "",
    billingAddressLines: [...buyer.addressLines, buyer.countryCode],
  };
}
