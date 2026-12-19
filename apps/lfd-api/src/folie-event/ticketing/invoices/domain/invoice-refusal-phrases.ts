import {
  isSellerRefusal,
  phraseOfSellerRefusal,
  type InvoiceRequestRefusal,
} from "../../../../invoicing/channels/requests/index.js";

/**
 * **Les refus de la facture d'une commande, en phrases** — lues par l'équipe
 * dans « Factures à reprendre », ou par l'acheteur quand « payer » les
 * oppose. Le vendeur a les phrases du bloc, qui renvoient à la fiche de la
 * société ; l'acheteur a les nôtres, qui renvoient à son adresse.
 */
export function phraseOfInvoiceRefusal(refusal: InvoiceRequestRefusal): string {
  if (isSellerRefusal(refusal)) {
    return phraseOfSellerRefusal(refusal);
  }
  switch (refusal.code) {
    case "buyer_siren_missing":
      return `La société « ${refusal.buyerName} » n'a pas donné son SIREN : une facture à une société le porte.`;
    case "buyer_vat_missing":
      return `La société « ${refusal.buyerName} » n'a pas donné son numéro de TVA : sa facture le porte.`;
    case "buyer_address_missing":
      return `« ${refusal.buyerName} » n'a pas d'adresse de facturation : la facture ne s'émet pas sans elle.`;
    case "buyer_country_unknown":
      return `Le pays de l'adresse de « ${refusal.buyerName} » ne se lit pas : il s'écrit en deux lettres (FR).`;
    default:
      return `La facture est refusée (${refusal.code}) : la fiche de la société ou l'adresse de l'acheteur est à compléter.`;
  }
}
