import { legalFormRequiresVat, toLegalForm } from "@lfd/contracts";

import { addressCountryCode } from "./facturx-parties.js";
import type { InvoicePaymentTerms } from "../value-objects/invoice-payment-terms.js";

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
  /** Le préfixe de numéro (lot ZA) ; `null` = pas encore posé, l'entité n'émet pas. */
  readonly invoicePrefix: string | null;
}

/** Ce qu'il faut savoir de l'**acheteur** — le payeur légal (Q3). */
export interface InvoiceBuyerFacts {
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  /**
   * L'adresse de facturation telle que la facture l'imprimera — les mêmes
   * lignes que le snapshot acheteur (`StatementBuyerReader`), jamais une
   * autre lecture.
   */
  readonly billingAddressLines: readonly string[];
}

export type InvoiceIssuanceBlockerCode =
  | "no_issuer"
  | "several_issuers"
  | "issuer_archived"
  | "seller_incomplete"
  | "payment_terms_missing"
  | "invoice_prefix_missing"
  | "order_delivery_unknown"
  | "order_unsettled"
  | "order_not_pointed"
  | "adjustment_pending"
  | "buyer_unknown"
  | "buyer_siren_missing"
  | "buyer_vat_missing"
  | "buyer_address_missing"
  | "buyer_country_unknown"
  | "public_payer_not_on_transfer"
  | "public_commitment_missing";

/** Un manque, nommé : le code pour l'écran, la phrase pour la personne. */
export interface InvoiceIssuanceBlocker {
  readonly code: InvoiceIssuanceBlockerCode;
  readonly message: string;
}

/**
 * **Pourquoi une facture ne pourrait pas être émise**, manque par manque
 * (plan `facture-emise.md`).
 *
 * Une liste et pas un booléen : le dossier et la fiche de l'entité l'affichent
 * telle quelle, et l'émission (E4) refusera en la citant. Écrite une fois ici,
 * elle ne peut pas dire à l'écran autre chose que ce que l'émission refusera.
 *
 * 🔴 Rien n'est comblé : un SIREN absent n'est pas déduit, un taux absent n'est
 * pas remplacé par le taux légal. Une facture qui imprime une valeur que
 * personne n'a saisie est pire qu'une facture qui ne part pas.
 *
 * Ne touche pas la porte d'activation (`activation-gate.ts`) : un compte actif
 * sans SIREN reste actif — il ne sera simplement pas facturable tant qu'on ne
 * l'a pas complété, et ce lot le rend visible au lieu de le bloquer.
 *
 * @param seller `null` quand aucune entité émettrice n'est en service.
 * @param buyer `null` quand le payeur est absent de l'annuaire.
 */
export function invoiceIssuanceBlockers(
  seller: InvoiceSellerFacts | null,
  buyer: InvoiceBuyerFacts | null,
): readonly InvoiceIssuanceBlocker[] {
  return [...sellerBlockers(seller), ...buyerBlockers(buyer)];
}

/**
 * Les manques pour un payeur, quand l'entité qui le facturera n'est pas encore
 * désignée : la seule entité en service, comme le mandat (`soleIssuer`). Aucune
 * → `no_issuer` ; plusieurs → `several_issuers`, plutôt qu'un choix au hasard.
 *
 * @param activeSellers les entités NON archivées.
 */
export function payerIssuanceBlockers(
  activeSellers: readonly InvoiceSellerFacts[],
  buyer: InvoiceBuyerFacts | null,
): readonly InvoiceIssuanceBlocker[] {
  const [sole, ...others] = activeSellers;
  if (sole !== undefined && others.length > 0) {
    return [severalIssuersBlocker(activeSellers.length), ...buyerBlockers(buyer)];
  }
  return invoiceIssuanceBlockers(sole ?? null, buyer);
}

/** La part du vendeur seule — ce que la fiche de l'entité affiche. */
export function sellerBlockers(
  seller: InvoiceSellerFacts | null,
): readonly InvoiceIssuanceBlocker[] {
  if (seller === null) {
    return [
      {
        code: "no_issuer",
        message:
          "Aucune entité émettrice n'est en service : en déclarer une (ou en remettre une en " +
          "service) dans Comptabilité › Entités juridiques.",
      },
    ];
  }
  const blockers: InvoiceIssuanceBlocker[] = [];
  if (seller.archived) {
    blockers.push({
      code: "issuer_archived",
      message: `L'entité « ${seller.name} » est archivée : une entité archivée n'émet plus rien.`,
    });
  }
  const identity = missingSellerIdentity(seller);
  if (identity.length > 0) {
    blockers.push({
      code: "seller_incomplete",
      message:
        `La fiche de l'entité « ${seller.name} » est incomplète (${identity.join(", ")}) : ` +
        "la compléter dans Comptabilité › Entités juridiques.",
    });
  }
  const terms = seller.paymentTerms.missing();
  if (terms.length > 0) {
    blockers.push({
      code: "payment_terms_missing",
      message:
        `Les mentions de paiement de l'entité « ${seller.name} » ne sont pas renseignées ` +
        `(${terms.join(", ")}) : les saisir sur sa fiche, carte « Mentions de la facture ».`,
    });
  }
  if (seller.invoicePrefix === null) {
    blockers.push(invoicePrefixMissingBlocker(seller.name));
  }
  return blockers;
}

/**
 * Pas de préfixe, pas de numéro (plan `plan-zero-faille.md`, F14, lot ZA) :
 * le numéro d'une pièce nomme son entité, et une entité qui n'en a pas ne
 * s'invente pas un nom. Exporté pour la numérotation, qui le relit en base
 * sous verrou et refuse avec la même phrase.
 */
export function invoicePrefixMissingBlocker(entityName: string): InvoiceIssuanceBlocker {
  return {
    code: "invoice_prefix_missing",
    message:
      `L'entité « ${entityName} » n'a pas de préfixe de numéro de facture : le poser sur sa ` +
      "fiche (Comptabilité › Entités juridiques), carte « Numérotation des factures ». Il ne " +
      "se change plus après la première facture.",
  };
}

/** Ce qu'il faut savoir d'un bon pour juger qu'il peut être facturé. */
export interface InvoiceOrderFacts {
  readonly reference: string;
  /** La date de livraison réelle (`AAAA-MM-JJ`), ou `null` : ni retrait ni livraison enregistrés. */
  readonly receivedOn: string | null;
  /** Remis, mais ses montants facturables ne sont pas posés (plan E6c2, § 1). Absent = soldé. */
  readonly unsettled?: boolean;
  /**
   * Le réglage « Le pointage retient la facture » le tient d'être pointé, et
   * il ne l'est pas (`le-pointage-et-les-rattrapages.md`). Absent = rien
   * n'est retenu.
   */
  readonly notPointed?: boolean;
  /** Un rattrapage d'argent proposé attend sa validation, depuis cet instant (§ 29). Absent ou `null` = aucun. */
  readonly adjustmentPendingSince?: Date | null;
}

/**
 * **Un bon remis mais pas soldé ne se facture pas** (plan
 * plan E6c2 (`documentation/commandes/bon-de-livraison.md`),
 * § 1) : la facture lit ce qui est parti (`billable_*`), et tant que le solde
 * n'est pas posé, personne ne sait ce que le bon doit. Il arrête la facture de
 * son payeur, nommé, plutôt que d'en disparaître en silence.
 *
 * Remplace la garde d'E6c1 (`order_shortfall_pending`), qui retenait tout
 * départ incomplet : une commande décidée et soldée se facture désormais sur
 * ses montants facturables.
 */
export function orderSettlementBlockers(
  orders: readonly InvoiceOrderFacts[],
): readonly InvoiceIssuanceBlocker[] {
  return orders
    .filter((order) => order.unsettled === true)
    .map((order) => ({
      code: "order_unsettled" as const,
      message:
        `Le bon ${order.reference} est remis, aucun reste n'est attendu, et pourtant son solde ` +
        "n'est pas posé : la facture ne sait pas ce qu'il doit. Lancer la réconciliation des bons " +
        "de livraison (POST admin/delivery-notes/reconcile) puis relire son compte rendu : la " +
        "commande y est nommée avec la cause (BL remis sans jour de réception ou sans montants).",
    }));
}

/**
 * Un bon sans date de livraison ne se facture pas (plan `plan-zero-faille.md`,
 * M5, décision de Hugo du 2026-10-22) : la date de la livraison est une mention
 * obligatoire, et la facture n'imprime jamais une date que personne n'a
 * constatée — ni la date demandée, ni le jour de l'émission. Un manque par bon,
 * qui nomme le bon et le geste de sortie.
 */
export function orderDeliveryBlockers(
  orders: readonly InvoiceOrderFacts[],
): readonly InvoiceIssuanceBlocker[] {
  return orders
    .filter((order) => order.receivedOn === null)
    .map((order) => ({
      code: "order_delivery_unknown" as const,
      message:
        `Le bon ${order.reference} n'a pas de date de livraison : ni son retrait au comptoir ` +
        "ni sa livraison en tournée n'ont été enregistrés. Enregistrer son retrait ou sa " +
        "livraison — ou l'annuler s'il n'a jamais été remis au client —, puis relancer la facture.",
    }));
}

/**
 * Plusieurs entités en service : laquelle émet la facture d'un payeur n'est
 * pas encore décidé (le plan prévoit une séquence par entité, § 5). On le dit
 * plutôt que d'en choisir une au hasard — la même prudence que `soleIssuer`.
 */
export function severalIssuersBlocker(count: number): InvoiceIssuanceBlocker {
  return {
    code: "several_issuers",
    message:
      `${String(count)} entités émettrices sont en service : choisir celle qui facture ce ` +
      "client n'est pas encore possible. Archiver celles qui n'émettent pas.",
  };
}

function buyerBlockers(buyer: InvoiceBuyerFacts | null): readonly InvoiceIssuanceBlocker[] {
  if (buyer === null) {
    return [
      {
        code: "buyer_unknown",
        message:
          "Le client payeur est introuvable dans l'annuaire : la facture n'a pas d'acheteur.",
      },
    ];
  }
  const blockers: InvoiceIssuanceBlocker[] = [];
  if (buyer.siren.trim() === "") {
    blockers.push({
      code: "buyer_siren_missing",
      message:
        `Le client « ${buyer.name} » n'a pas de SIREN : le renseigner (ou son SIRET) sur sa ` +
        "fiche client, rubrique identité légale.",
    });
  }
  if (vatNumberRequired(buyer.legalForm) && buyer.vatNumber.trim() === "") {
    blockers.push({
      code: "buyer_vat_missing",
      message:
        `Le client « ${buyer.name} » est assujetti à la TVA mais n'a pas de numéro de TVA ` +
        "intracommunautaire : le renseigner sur sa fiche client.",
    });
  }
  blockers.push(...buyerAddressBlockers(buyer));
  return blockers;
}

/**
 * BR-10 / BR-11 (A43, Hugo, 2026-10-09) : sans adresse ou sans pays relisible,
 * le XML n'a pas de `ram:CountryID` acheteur et EN 16931 le refuse. Seul le
 * pays est exigé — ni le code postal ni la ville ne le sont pour l'acheteur.
 */
function buyerAddressBlockers(buyer: InvoiceBuyerFacts): readonly InvoiceIssuanceBlocker[] {
  if (buyer.billingAddressLines.every((line) => line.trim() === "")) {
    return [
      {
        code: "buyer_address_missing",
        message:
          `Le client « ${buyer.name} » n'a pas d'adresse de facturation : ajoutez l'adresse de ` +
          `facturation de « ${buyer.name} » sur sa fiche client, rubrique adresses.`,
      },
    ];
  }
  if (addressCountryCode(buyer.billingAddressLines) === null) {
    return [
      {
        code: "buyer_country_unknown",
        message:
          `Le pays de l'adresse de facturation de « ${buyer.name} » ne se relit pas : écrivez le ` +
          "pays en toutes lettres (France) ou en code à deux lettres (BE, IT…) sur sa fiche client.",
      },
    ];
  }
  return [];
}

function missingSellerIdentity(seller: InvoiceSellerFacts): readonly string[] {
  const missing: string[] = [];
  if (seller.rcs.trim() === "") {
    missing.push("le RCS");
  }
  if (vatNumberRequired(seller.legalForm) && seller.vatNumber.trim() === "") {
    missing.push("le numéro de TVA intracommunautaire");
  }
  return missing;
}

/**
 * La règle de `requiresVatNumber` du compte client (`account/domain/
 * value-objects/vat-liability.ts`, lue le 2026-10-08) : la table forme →
 * assujettissement de `@lfd/contracts`, et une forme hors catalogue réputée
 * assujettie. Redite ici parce que la comptabilité n'importe pas le contexte
 * `account` ; la table, elle, reste unique.
 */
function vatNumberRequired(legalForm: string): boolean {
  const form = toLegalForm(legalForm);
  return form === null ? true : legalFormRequiresVat(form);
}
