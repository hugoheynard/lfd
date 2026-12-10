import {
  phraseOfSellerRefusal,
  type CommitmentField,
  type InvoiceRequestRefusal,
  type InvoiceRequestRefusalCode,
} from "../../../../invoicing/channels/requests/index.js";

/**
 * **La phrase d'un refus de l'émission** : le code vient de la demande
 * refusée (`invoice-request-refusals.ts`). Les manques du vendeur se disent
 * par la phrase que le bloc de la facture publie (`phraseOfSellerRefusal`) ;
 * ceux de l'acheteur et des bons renvoient aux écrans de l'application, qui
 * sait où l'on corrige (`le-bloc-invoicing.md`, § 2.1).
 */
export function phraseOfRefusal<C extends InvoiceRequestRefusalCode>(
  refusal: InvoiceRequestRefusal<C>,
): string {
  const phrase: (refusal: InvoiceRequestRefusal<C>) => string = PHRASES[refusal.code];
  return phrase(refusal);
}

type PhraseBook = {
  readonly [C in InvoiceRequestRefusalCode]: (refusal: InvoiceRequestRefusal<C>) => string;
};

const PHRASES: PhraseBook = {
  no_issuer: phraseOfSellerRefusal,
  issuer_archived: phraseOfSellerRefusal,
  seller_incomplete: phraseOfSellerRefusal,
  payment_terms_missing: phraseOfSellerRefusal,
  invoice_prefix_missing: phraseOfSellerRefusal,
  buyer_unknown: () =>
    "Le client payeur est introuvable dans l'annuaire : la facture n'a pas d'acheteur.",
  buyer_siren_missing: ({ buyerName }) =>
    `Le client « ${buyerName} » n'a pas de SIREN : le renseigner (ou son SIRET) sur ` +
    "sa fiche client, rubrique identité légale.",
  buyer_vat_missing: ({ buyerName }) =>
    `Le client « ${buyerName} » est assujetti à la TVA mais n'a pas de numéro de TVA ` +
    "intracommunautaire : le renseigner sur sa fiche client.",
  buyer_address_missing: ({ buyerName }) =>
    `Le client « ${buyerName} » n'a pas d'adresse de facturation : ajoutez ` +
    `l'adresse de facturation de « ${buyerName} » sur sa fiche client, rubrique ` +
    "adresses.",
  buyer_country_unknown: ({ buyerName }) =>
    `Le pays de l'adresse de facturation de « ${buyerName} » ne se relit pas : ` +
    "écrivez le pays en toutes lettres (France) ou en code à deux lettres (BE, IT…) sur sa " +
    "fiche client.",
  public_payer_not_on_transfer: ({ buyerName }) =>
    `Le client « ${buyerName} » est un organisme public : il règle par virement. ` +
    "Posez le virement comme moyen d'encaissement chez cette entité (fiche client, moyen " +
    "d'encaissement), puis relancez la facture.",
  public_commitment_missing: ({ buyerName, missing, references }) => {
    const several = references.length > 1;
    return (
      `Le client « ${buyerName} » exige ` +
      `${missing.map((field) => COMMITMENT_LABELS[field]).join(" et ")} sur ses factures ` +
      `(fiche Chorus Pro), et ${several ? "les bons" : "le bon"} ` +
      `${references.join(", ")} n'en ${several ? "portent" : "porte"} pas : ` +
      "corrigez l'engagement de chaque commande (fiche commande, « Engagement budgétaire »), " +
      "puis relancez la facture."
    );
  },
};

const COMMITMENT_LABELS: Readonly<Record<CommitmentField, string>> = {
  commitment_number: "le numéro d'engagement",
  service_code: "le code service",
};
