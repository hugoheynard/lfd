import { isPublicLegalForm, legalFormRequiresVat, toLegalForm } from "@lfd/contracts";

import type { InvoiceBudgetCommitment } from "../value-objects/invoice-budget-commitment.js";
import type {
  InvoicePaymentTerms,
  PaymentTermCode,
} from "../../../issuer/domain/value-objects/invoice-payment-terms.js";
import {
  BANK_CARD,
  COMPANY_BUYER_KIND,
  SEPA_CREDIT_TRANSFER,
  type InvoiceBuyerKind,
  type InvoicePaymentMeans,
} from "../entities/invoice.types.js";
import { addressCountryCode } from "../../../documents/domain/services/facturx-parties.js";

/**
 * **Ce que l'émission refuse d'une demande, par codes** (`le-bloc-invoicing.md`,
 * § 3.1) : les invariants de toute facture — vendeur en service et complet,
 * préfixe posé, acheteur complet, payeur public au virement et avec son
 * engagement. Un code porte ce qu'il faut pour dire le manque (un nom, les
 * champs absents) ; la phrase, qui renvoie aux écrans, est à l'application
 * (`invoice-issuance-blockers.ts`).
 *
 * 🔴 Rien n'est comblé : un SIREN absent n'est pas déduit, un taux absent
 * n'est pas remplacé par le taux légal.
 */

/**
 * Ce qu'il faut savoir du **vendeur** pour juger qu'une facture peut partir :
 * l'identité qui s'imprime, et les mentions de paiement. Une copie à plat,
 * rendue par `invoiceSellerFactsOf` — jamais l'agrégat.
 */
export interface InvoiceSellerFacts {
  readonly legalEntityId: string;
  readonly name: string;
  readonly legalForm: string;
  readonly rcs: string;
  readonly vatNumber: string;
  readonly archived: boolean;
  readonly paymentTerms: InvoicePaymentTerms;
  /** Le préfixe de numéro ; `null` = pas encore posé, l'entité n'émet pas. */
  readonly invoicePrefix: string | null;
}

/** Ce qu'il faut savoir de l'**acheteur** — le payeur légal. */
export interface InvoiceBuyerFacts {
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  /** L'adresse de facturation telle que la facture l'imprimera. */
  readonly billingAddressLines: readonly string[];
}

/** Ce qui manque à l'identité du vendeur. */
export type SellerIdentityField = "rcs" | "vat_number";

/** Ce que le payeur public exige et que la facture ne porte pas. */
export type CommitmentField = "commitment_number" | "service_code";

/** Ce que chaque code porte, en plus de lui-même, pour dire le manque. */
export interface InvoiceRequestRefusalDetails {
  readonly no_issuer: Readonly<Record<never, never>>;
  readonly issuer_archived: { readonly entityName: string };
  readonly seller_incomplete: {
    readonly entityName: string;
    readonly missing: readonly SellerIdentityField[];
  };
  readonly payment_terms_missing: {
    readonly entityName: string;
    readonly missing: readonly PaymentTermCode[];
  };
  readonly invoice_prefix_missing: { readonly entityName: string };
  readonly buyer_unknown: Readonly<Record<never, never>>;
  readonly buyer_siren_missing: { readonly buyerName: string };
  readonly buyer_vat_missing: { readonly buyerName: string };
  readonly buyer_address_missing: { readonly buyerName: string };
  readonly buyer_country_unknown: { readonly buyerName: string };
  readonly public_payer_not_on_transfer: { readonly buyerName: string };
  readonly public_commitment_missing: {
    readonly buyerName: string;
    readonly missing: readonly CommitmentField[];
    readonly references: readonly string[];
  };
}

/** Les codes, à plat. */
export type InvoiceRequestRefusalCode = keyof InvoiceRequestRefusalDetails;

/** Un refus de la demande, et de quoi le dire. */
export type InvoiceRequestRefusal<C extends InvoiceRequestRefusalCode = InvoiceRequestRefusalCode> =
  { [K in C]: { readonly code: K } & InvoiceRequestRefusalDetails[K] }[C];

/**
 * Comment la facture demande d'être réglée, réduit à ce que le filet du payeur
 * public juge : `"transfer"` (virement), `"card"` (acquittée par carte : le
 * code 48 ET un déjà-payé, BT-113), `"nothing_due"` (rien à payer, plan des
 * commandes à zéro, § 2.4), ou `"other"` (prélèvement, aucun moyen nommé, ou
 * une carte encore à payer — refusée à un payeur public, qui règle par
 * virement).
 */
export type InvoiceSettlementKind = "transfer" | "card" | "nothing_due" | "other";

/**
 * Ce que le filet du payeur public lit du moyen de la facture. Une facture
 * rien à payer n'a pas de moyen, et n'est pas un prélèvement : elle se lit
 * avant le moyen. Le code 48 ne dit pas à lui seul « déjà payée » : c'est le
 * déjà-payé (`prepaid`) qui la fait acquittée.
 */
export function settlementKindOf(
  means: InvoicePaymentMeans | null,
  nothingDue: boolean,
  prepaid: boolean,
): InvoiceSettlementKind {
  if (nothingDue) {
    return "nothing_due";
  }
  if (means?.code === SEPA_CREDIT_TRANSFER) {
    return "transfer";
  }
  return means?.code === BANK_CARD && prepaid ? "card" : "other";
}

/**
 * Ce que la fiche Chorus d'un payeur public exige sur ses factures. `null`
 * pour un payeur sans fiche (tout payeur privé).
 */
export interface PayerCommitmentRequirement {
  readonly commitmentRequired: boolean;
  readonly serviceCodeRequired: boolean;
}

/** Les codes que `sellerRefusals` peut rendre : les manques du vendeur. */
export type SellerRefusalCode =
  | "no_issuer"
  | "issuer_archived"
  | "seller_incomplete"
  | "payment_terms_missing"
  | "invoice_prefix_missing";

/** La part du vendeur seule. `null` : aucune entité en service. */
export function sellerRefusals(
  seller: InvoiceSellerFacts | null,
): readonly InvoiceRequestRefusal<SellerRefusalCode>[] {
  if (seller === null) {
    return [{ code: "no_issuer" }];
  }
  const entityName = seller.name;
  const refusals: InvoiceRequestRefusal<SellerRefusalCode>[] = [];
  if (seller.archived) {
    refusals.push({ code: "issuer_archived", entityName });
  }
  const identity = missingSellerIdentity(seller);
  if (identity.length > 0) {
    refusals.push({ code: "seller_incomplete", entityName, missing: identity });
  }
  const terms = seller.paymentTerms.missingTerms();
  if (terms.length > 0) {
    refusals.push({ code: "payment_terms_missing", entityName, missing: terms });
  }
  if (seller.invoicePrefix === null) {
    refusals.push({ code: "invoice_prefix_missing", entityName });
  }
  return refusals;
}

/**
 * La part de l'acheteur. `null` : absent de l'annuaire. Un particulier
 * (`one_off_person`, `plan-facture-libre.md`, § 2.3) n'a ni SIREN ni numéro
 * de TVA : ils ne sont exigés que d'une société ou d'un pro ; nom, adresse et
 * pays le restent (BR-10, BR-11).
 */
export function buyerRefusals(
  buyer: InvoiceBuyerFacts | null,
  kind: InvoiceBuyerKind = COMPANY_BUYER_KIND,
): readonly InvoiceRequestRefusal[] {
  if (buyer === null) {
    return [{ code: "buyer_unknown" }];
  }
  const buyerName = buyer.name;
  const refusals: InvoiceRequestRefusal[] = [];
  const person = kind === "one_off_person";
  if (!person && buyer.siren.trim() === "") {
    refusals.push({ code: "buyer_siren_missing", buyerName });
  }
  if (!person && vatNumberRequired(buyer.legalForm) && buyer.vatNumber.trim() === "") {
    refusals.push({ code: "buyer_vat_missing", buyerName });
  }
  // BR-10 / BR-11 : sans adresse ou sans pays relisible, EN 16931 refuse le XML.
  if (buyer.billingAddressLines.every((line) => line.trim() === "")) {
    refusals.push({ code: "buyer_address_missing", buyerName });
  } else if (addressCountryCode(buyer.billingAddressLines) === null) {
    refusals.push({ code: "buyer_country_unknown", buyerName });
  }
  return refusals;
}

/**
 * **Une facture publique ne s'émet jamais au prélèvement** : un organisme
 * public règle par virement. Une facture carte, déjà acquittée, ou rien à
 * payer, n'est pas retenue ici.
 */
export function publicPayerMeansRefusals(
  buyer: Pick<InvoiceBuyerFacts, "name" | "legalForm"> | null,
  settlement: InvoiceSettlementKind,
): readonly InvoiceRequestRefusal[] {
  if (buyer === null || settlement !== "other" || !isPublicForm(buyer.legalForm)) {
    return [];
  }
  return [{ code: "public_payer_not_on_transfer", buyerName: buyer.name }];
}

/**
 * **Le filet de l'engagement à l'émission** : la fiche Chorus posée ou
 * durcie après la commande. Une facture découpée par engagement n'en porte
 * qu'un : il suffit de juger le sien.
 */
export function publicCommitmentRefusals(
  buyerName: string,
  requirement: PayerCommitmentRequirement | null,
  commitment: InvoiceBudgetCommitment | null,
  references: readonly string[],
): readonly InvoiceRequestRefusal[] {
  if (requirement === null) {
    return [];
  }
  const missing: CommitmentField[] = [];
  if (requirement.commitmentRequired && (commitment?.number ?? "") === "") {
    missing.push("commitment_number");
  }
  if (requirement.serviceCodeRequired && (commitment?.serviceCode ?? "") === "") {
    missing.push("service_code");
  }
  return missing.length === 0
    ? []
    : [{ code: "public_commitment_missing", buyerName, missing, references: [...references] }];
}

function missingSellerIdentity(seller: InvoiceSellerFacts): readonly SellerIdentityField[] {
  const missing: SellerIdentityField[] = [];
  if (seller.rcs.trim() === "") {
    missing.push("rcs");
  }
  if (vatNumberRequired(seller.legalForm) && seller.vatNumber.trim() === "") {
    missing.push("vat_number");
  }
  return missing;
}

/**
 * La règle de `requiresVatNumber` du compte client : la table forme →
 * assujettissement de `@lfd/contracts`, et une forme hors catalogue réputée
 * assujettie. La table reste unique.
 */
function vatNumberRequired(legalForm: string): boolean {
  const form = toLegalForm(legalForm);
  return form === null ? true : legalFormRequiresVat(form);
}

function isPublicForm(legalForm: string): boolean {
  const form = toLegalForm(legalForm);
  return form !== null && isPublicLegalForm(form);
}
