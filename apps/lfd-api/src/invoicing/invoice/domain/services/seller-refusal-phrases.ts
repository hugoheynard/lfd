import { PAYMENT_TERM_LABELS } from "../../../issuer/domain/value-objects/invoice-payment-terms.js";
import {
  sellerRefusals,
  type InvoiceRequestRefusal,
  type InvoiceSellerFacts,
  type SellerIdentityField,
  type SellerRefusalCode,
} from "./invoice-request-refusals.js";

/**
 * **La phrase d'un refus du vendeur.** Le vendeur est l'entité émettrice, que
 * le bloc tient : la phrase est la sienne, la même pour toute application qui
 * la cite (fiche de l'entité, dossier, émission refusée). Elle renvoie aux
 * écrans de Comptabilité › Entités juridiques, où l'on corrige.
 */
export function phraseOfSellerRefusal<C extends SellerRefusalCode>(
  refusal: InvoiceRequestRefusal<C>,
): string {
  const phrase: (refusal: InvoiceRequestRefusal<C>) => string = SELLER_PHRASES[refusal.code];
  return phrase(refusal);
}

/**
 * **Ce qui manque à une entité pour facturer**, en phrases — la liste que la
 * fiche de l'entité affiche. Vide : elle peut émettre.
 */
export function sellerMissingToInvoice(seller: InvoiceSellerFacts): readonly string[] {
  return sellerRefusals(seller).map(phraseOfSellerRefusal);
}

/**
 * **Ce refus tient-il au vendeur ?** — à la fiche de la société, que l'on
 * corrige dans Comptabilité, et non à l'acheteur. Une application qui juge
 * une demande par `IssuanceReadiness` y fait le tri : le vendeur se juge à
 * la mise en vente, l'acheteur au moment de payer.
 */
export function isSellerRefusal(
  refusal: InvoiceRequestRefusal,
): refusal is InvoiceRequestRefusal<SellerRefusalCode> {
  return refusal.code in SELLER_PHRASES;
}

type SellerPhraseBook = {
  readonly [C in SellerRefusalCode]: (refusal: InvoiceRequestRefusal<C>) => string;
};

const SELLER_PHRASES: SellerPhraseBook = {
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
};

const IDENTITY_LABELS: Readonly<Record<SellerIdentityField, string>> = {
  rcs: "le RCS",
  vat_number: "le numéro de TVA intracommunautaire",
};
