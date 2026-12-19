import type { InvoiceBuyer, InvoiceBuyerKind } from "../../../../invoicing/channels/body/index.js";
import {
  BillingDetails,
  type BillingDetailsState,
} from "../../selection/domain/billing-details.js";

/**
 * **L'application qui vend, telle que la facture la nomme** : chaque pièce
 * que Folie Event demande la porte, et l'export comptable sépare ainsi ses
 * ventes de celles de La Folie Coffee. Une VALEUR écrite dans
 * `invoice.issuing_application` (`CHECK invoice_issuing_application_known`) :
 * elle ne se renomme que par migration. Un tiret, pas un souligné : la forme
 * d'un identifiant d'application (`IssuingApplication`) n'admet que lui.
 */
export const FOLIE_EVENT_ISSUING_APPLICATION = "folie-event";

/** L'acheteur d'une facture de billets, et sa sorte. */
export interface PurchaseInvoiceBuyer {
  readonly kind: InvoiceBuyerKind;
  readonly buyer: InvoiceBuyer;
}

/**
 * **L'acheteur figé d'une facture de billets** (`plan-e5.md`, § 12.2 q9 et
 * § 12.5) : un particulier à son nom (`one_off_person`), ou la société dont
 * il a donné la raison sociale et le SIREN (`one_off_business`). Le payeur
 * opaque de la pièce est la commande : un acheteur de billets n'a pas de
 * compte. Un particulier n'a ni SIREN, ni TVA, ni forme ; ces champs restent
 * vides, et l'émission ne les exige pas de lui.
 */
export function purchaseInvoiceBuyer(
  purchaseId: string,
  buyerName: string,
  billing: BillingDetailsState,
): PurchaseInvoiceBuyer {
  const details = BillingDetails.of(billing);
  const { companyName, siren, vatNumber } = billing;
  return {
    kind: companyName === null ? "one_off_person" : "one_off_business",
    buyer: {
      companyId: purchaseId,
      name: companyName ?? buyerName,
      legalForm: "",
      siret: "",
      siren: siren ?? "",
      vatNumber: vatNumber ?? "",
      billingAddressLines: details.addressLines,
    },
  };
}
