import type { EventDeliveryAddressFields } from "../../../event/domain/value-objects/event-delivery-address.js";

/**
 * **À qui livrer** : la personne et l'adresse, hors du contenu figé pour pouvoir
 * s'effacer. `none` : un retrait n'en a pas. `erased` : elles ont été effacées.
 */
export type PurchaseOrderRecipient =
  | { readonly kind: "none" }
  | {
      readonly kind: "known";
      readonly name: string | null;
      readonly phone: string | null;
      readonly address: EventDeliveryAddressFields;
    }
  | { readonly kind: "erased"; readonly at: Date };
