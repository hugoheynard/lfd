import {
  supplementPhrase,
  substitutionPhrase,
} from "../../../orders/supplement/domain/services/substitution-ceiling-wording.js";
import { gesturePhrase } from "../../../orders/supplement/domain/services/gesture-wording.js";
import type {
  FrozenInvoiceLine,
  FrozenInvoiceOrder,
  InvoiceLineSubstitution,
} from "./invoice-dossier.types.js";

/** Ce que la ligne d'un complément, ou à geste, dit d'elle ; `undefined` sinon. */
export function lineSubstitutionOf(
  order: FrozenInvoiceOrder,
  line: FrozenInvoiceLine,
): InvoiceLineSubstitution | undefined {
  const { substitution, supplementOf } = order;
  // Aucune remise de plafond ni aucun geste ne porte sur un cadeau.
  if (line.gift === true) {
    return undefined;
  }
  const gestureOn = line.gestureOn ?? order.gestureOn;
  if (substitution !== undefined) {
    return {
      supplementReference: order.reference,
      phrase: substitutionPhrase(substitution.replaced, substitution.originReference),
    };
  }
  if (gestureOn !== undefined) {
    return {
      supplementReference: order.reference,
      phrase: gesturePhrase(gestureOn.originReference),
    };
  }
  return supplementOf === undefined
    ? undefined
    : {
        supplementReference: order.reference,
        phrase: supplementPhrase(supplementOf.originReference),
      };
}
