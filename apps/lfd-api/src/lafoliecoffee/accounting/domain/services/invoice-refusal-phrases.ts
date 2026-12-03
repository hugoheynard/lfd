import { PAYMENT_TERM_LABELS } from "../../../../invoicing/issuer/domain/value-objects/invoice-payment-terms.js";
import type {
  CommitmentField,
  InvoiceRequestRefusal,
  InvoiceRequestRefusalCode,
  SellerIdentityField,
} from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";

/**
 * **La phrase d'un refus de l'émission** : le code vient de la demande
 * refusée (`invoice-request-refusals.ts`), la phrase renvoie aux écrans de
 * l'application — c'est elle qui sait où l'on corrige
 * (`plan-bloc-invoicing.md`, § 3.1 et § 3.5).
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
  no_issuer: () =>
    "Aucune entité émettrice n'est en service : en déclarer une (ou en remettre une en " +
    "service) dans Comptabilité › Entités juridiques.",
  issuer_archived: ({ entityName }) =>
    `L'entité « ${entityName} » est archivée : une entité archivée n'émet plus rien.`,
  seller_incomplete: ({ entityName, missing }) =>
    `La fiche de l'entité « ${entityName} » est incomplète ` +
    `(${missing.map((field) => IDENTITY_LABELS[field]).join(", ")}) : ` +
    "la compléter dans Comptabilité › Entités juridiques.",
  payment_terms_missing: ({ entityName, missing }) =>
    `Les mentions de paiement de l'entité « ${entityName} » ne sont pas renseignées ` +
    `(${missing.map((term) => PAYMENT_TERM_LABELS[term]).join(", ")}) : les saisir ` +
    "sur sa fiche, carte « Mentions de la facture ».",
  invoice_prefix_missing: ({ entityName }) =>
    `L'entité « ${entityName} » n'a pas de préfixe de numéro de facture : le poser ` +
    "sur sa fiche (Comptabilité › Entités juridiques), carte « Numérotation des factures ». " +
    "Il ne se change plus après la première facture.",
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

const IDENTITY_LABELS: Readonly<Record<SellerIdentityField, string>> = {
  rcs: "le RCS",
  vat_number: "le numéro de TVA intracommunautaire",
};

const COMMITMENT_LABELS: Readonly<Record<CommitmentField, string>> = {
  commitment_number: "le numéro d'engagement",
  service_code: "le code service",
};
