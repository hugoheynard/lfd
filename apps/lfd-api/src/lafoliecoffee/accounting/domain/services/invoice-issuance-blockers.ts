import {
  buyerRefusals,
  sellerRefusals,
  type InvoiceBuyerFacts,
  type InvoiceRequestRefusal,
  type InvoiceRequestRefusalCode,
  type InvoiceSellerFacts,
} from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";
import { phraseOfRefusal } from "./invoice-refusal-phrases.js";

export type {
  InvoiceBuyerFacts,
  InvoiceSellerFacts,
} from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";

export type InvoiceIssuanceBlockerCode =
  | InvoiceRequestRefusalCode
  | "several_issuers"
  | "order_delivery_unknown"
  | "order_unsettled"
  | "order_not_pointed"
  | "adjustment_pending";

/** Un manque, nommé : le code pour l'écran, la phrase pour la personne. */
export interface InvoiceIssuanceBlocker {
  readonly code: InvoiceIssuanceBlockerCode;
  readonly message: string;
}

/** Un refus de la demande, dit avec sa phrase. */
export function blockerOfRefusal(refusal: InvoiceRequestRefusal): InvoiceIssuanceBlocker {
  return { code: refusal.code, message: phraseOfRefusal(refusal) };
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
  return sellerRefusals(seller).map(blockerOfRefusal);
}

/**
 * Pas de préfixe, pas de numéro (plan `plan-zero-faille.md`, F14, lot ZA) :
 * le numéro d'une pièce nomme son entité, et une entité qui n'en a pas ne
 * s'invente pas un nom. Exporté pour la numérotation, qui le relit en base
 * sous verrou et refuse avec la même phrase.
 */
export function invoicePrefixMissingBlocker(entityName: string): InvoiceIssuanceBlocker {
  return blockerOfRefusal({ code: "invoice_prefix_missing", entityName });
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
  return buyerRefusals(buyer).map(blockerOfRefusal);
}
