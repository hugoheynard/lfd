import type { InvoiceVatBreakdown, SaleUnit } from "@lfd/money";

import type { InvoiceUnitCode } from "../../../../invoicing/channels/body/index.js";
import type { InvoicePriceDiscount } from "../../../../invoicing/channels/body/index.js";

/**
 * Les types du **simulateur de dossier de facturation** (plan
 * `documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md`) :
 * ce qu'il reçoit — les bons tels que figés — et ce qu'il rend — la facture
 * calculée en une fois, et les trois écarts qui la séparent de la somme des bons.
 */

/** Le mode de TVA du port figé sur le bon ; `null` = bon d'avant le réglage, taxé au taux normal. */
export type FrozenDeliveryVatMode = "standard" | "follows_goods";

/** Une ligne de bon, telle que figée à la passation. */
export interface FrozenInvoiceLine {
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly unitPriceMillicents: number;
  /** Le `Decimal(5,2)` lu tel quel (« 5.50 ») : normalisé par le calcul, jamais par l'appelant. */
  readonly vatRate: string;
  /** Des pièces, ou des grammes si `saleUnit = weight` — un entier dans l'unité de la ligne. */
  readonly quantity: number;
  /**
   * L'unité figée sur la ligne (`order_lines` / `delivery_note_line.sale_unit`).
   * Obligatoire : une ligne lue sans unité se facturerait à la pièce, et des
   * grammes partiraient en pièces (plan `vente-au-poids.md`, § 3 bis).
   * Prix au kilo quand elle vaut `weight`.
   */
  readonly saleUnit: SaleUnit;
  readonly lineTotalCents: number;
  /**
   * La ligne entrait-elle dans l'assiette de la remise de retrait, figé à la
   * passation (R2 de l'ancien plan des exclusions, `promotions.md`, § 2.17).
   * Absent = éligible : ce qu'étaient toutes les lignes avant les exclusions,
   * et ce que la colonne dit d'elles.
   */
  readonly pickupDiscountEligible?: boolean;
  /**
   * `AAAA-MM-JJ` — le jour de l'envoi qui l'a portée, quand ce n'est pas celui
   * du bon : une ligne d'un reste livré à un autre jour (plan E7 reliquat,
   * L5b). Absent = le jour demandé du bon.
   */
  readonly deliveryDate?: string;
  /**
   * La promotion « dans le prix affiché » qui a fait ce prix, lue dans la
   * trace figée de la ligne de commande (`invoice-price-discount.ts`).
   * Absent = aucune, ou elle ne se chiffre pas honnêtement.
   */
  readonly priceDiscount?: InvoicePriceDiscount;
  /**
   * Le geste commercial que la ligne porte elle-même, sur le bon de cette
   * commande (`le-geste-commercial.md`, § 3) : la facture le dit sous elle
   * et ne la fond pas dans les articles au prix normal. Absent : aucun.
   */
  readonly gestureOn?: { readonly originReference: string };
  /**
   * Le cadeau de la commande, remis avec elle (`invoice-gift-line.ts`) : 0 €, à la
   * quantité livrée. Il n'entre dans aucun partage de remise ni de port. Absent : une
   * ligne payée, même tombée à 0 €.
   */
  readonly gift?: true;
  /**
   * Le chemin du prix, lu dans la trace figée : le prix catalogue, puis chaque
   * étage qui l'a changé (mercuriale, volume, promotion, geste). Absent quand
   * la trace manque ou ne se lit pas. Ne sert qu'à l'export des lignes : la
   * facture ne le relit pas.
   */
  readonly priceTrace?: FrozenLinePriceTrace;
}

/** Le chemin d'un prix : le catalogue, puis les étages dans l'ordre. */
export interface FrozenLinePriceTrace {
  readonly catalogUnitPriceMillicents: number;
  readonly steps: readonly {
    readonly stage: string;
    readonly label: string;
    readonly resultMillicents: number;
  }[];
}

/** Une part de TVA figée sur un bon. */
export interface FrozenOrderVatShare {
  readonly rate: number;
  readonly amountCents: number;
}

/** Une part figée d'une remise de panier, sur un taux, HT en centimes. */
export interface FrozenInvoiceDiscountPart {
  readonly rate: number;
  readonly amountCents: number;
}

/**
 * **Une remise de panier d'un bon**, dans l'ordre d'application (`documentation/promotions/promotions.md`, § 2.11, lot M5). Lue par le repli unique `frozenBasketDiscountsOf` : la
 * table `order_discounts` si la commande y a des remises actives, sinon les
 * colonnes `discount_*` comme une remise de rang 1.
 */
export interface FrozenInvoiceDiscount {
  /** `null` = remise reprise d'avant L9 : elle garde la clé de la remise client. */
  readonly promotionId: string | null;
  /**
   * `ceiling` : la remise qui ramène le complément d'un remplacement au prix
   * de l'article remplacé (`le-pointage-et-les-rattrapages.md`) — sa
   * propre clé à la facture. Absente : une remise de promotion.
   */
  readonly kind?: "ceiling";
  /** Le libellé figé, en français ; `null` sans libellé (repli « Remise »). */
  readonly label: string | null;
  /**
   * Ses parts par taux sur CE qui est facturé — `delivery_note_discounts`
   * des bons remis quand ils en ont, sinon `order_discounts.vat_shares` ;
   * `null` = non figées (commande non reprise) : le bon se découpe alors comme
   * avant M5, sur le total de sa remise.
   */
  readonly parts: readonly FrozenInvoiceDiscountPart[] | null;
}

/**
 * **Ce qu'un complément de remplacement remplace** (`plan-prix-du-remplacement.md`,
 * § 2.3 bis) : ses lignes ne se regroupent pas avec d'autres, et sa remise de
 * plafond se nomme par les articles remplacés et la commande d'origine.
 */
export interface FrozenInvoiceSubstitution {
  readonly originReference: string;
  /** Dans l'ordre de la saisie ; un au moins. */
  readonly replaced: readonly {
    readonly productName: string;
    readonly quantity: number;
    readonly saleUnit: SaleUnit;
  }[];
}

/** Un bon du dossier, montants lus tels quels. */
export interface FrozenInvoiceOrder {
  readonly reference: string;
  /** Le bon est le complément d'un remplacement d'article. Absent : il ne l'est pas. */
  readonly substitution?: FrozenInvoiceSubstitution;
  /**
   * Le bon est le complément « article en plus » de cette commande : ses
   * lignes ne se regroupent pas avec d'autres, et la facture dit « Complément
   * de … » sous elles. Absent : il ne l'est pas.
   */
  readonly supplementOf?: { readonly originReference: string };
  /** Le bon est le complément d'un geste commercial sur cette commande : comme `supplementOf`. */
  readonly gestureOn?: { readonly originReference: string };
  readonly createdAt: Date;
  /** `AAAA-MM-JJ`, ou `null` : le bon n'a aucune date demandée. */
  readonly requestedDeliveryDate: string | null;
  readonly lines: readonly FrozenInvoiceLine[];
  readonly discountCents: number;
  /**
   * Ses remises de panier (lot M5). Absent ou d'au plus une remise : le bon se
   * découpe comme avant M5, sous la clé de la remise client.
   */
  readonly basketDiscounts?: readonly FrozenInvoiceDiscount[];
  readonly voucherDiscountCents: number;
  readonly deliveryFeeCents: number;
  readonly deliveryVatMode: FrozenDeliveryVatMode | null;
  readonly lateFeeCents: number;
  /** Lu dans `lateFeeAdjustment` ; `null` quand le bon ne l'a pas figé. */
  readonly lateFeeVatRate: number | null;
  /** `null` = bon d'avant le 2026-09-07, TVA non ventilée. */
  readonly vatShares: readonly FrozenOrderVatShare[] | null;
  readonly vatCents: number;
  readonly totalCents: number;
}

/** Une ligne de facture : un produit, à un prix, à un taux. */
export interface InvoiceLine {
  readonly sku: string;
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  /** Le nom du bon le plus récent de la clé. */
  readonly label: string;
  /** Les autres noms portés par les bons de la clé — « vendu aussi sous… ». */
  readonly otherLabels: readonly string[];
  /** L'unité de la quantité (UN/ECE Rec 20) — `H87` (pièce) ou `KGM` (vente au poids). */
  readonly unitCode: InvoiceUnitCode;
  /**
   * La quantité en millièmes de l'unité : pièces × 1 000, ou des grammes pour
   * `KGM`. Un seul sens, quelle que soit l'unité (plan vente au poids, § 3 bis).
   */
  readonly quantityThousandths: number;
  /** Σ `lineTotalCents` des bons de la clé — repris, pas recalculé (F6). */
  readonly amountCents: number;
  /**
   * Ce que les bons annonçaient pour la clé : Σ `lineTotalCents`. Égal à
   * `amountCents` depuis F6 ; gardé parce que le corps JSON des arrêtés le
   * porte, et que ceux figés avant F6 en diffèrent.
   */
  readonly ordersLineTotalCents: number;
  /** Première et dernière date demandée ; `null` si aucun bon de la clé n'en porte. */
  readonly firstDeliveryDate: string | null;
  readonly lastDeliveryDate: string | null;
  /**
   * `false` = ces lignes étaient exclues de la remise de retrait : elles font
   * une ligne de facture à part, sinon la remise se répartirait sur elles.
   * Absent = éligibles, le cas de toute ligne d'avant les exclusions.
   */
  readonly pickupDiscountEligible?: false;
  /** La remise de promotion commune aux bons de la ligne — elle fait partie de la clé. */
  readonly priceDiscount?: InvoicePriceDiscount;
  /** Le complément de remplacement dont la ligne vient — il fait partie de la clé. */
  readonly substitution?: InvoiceLineSubstitution;
  /** Le cadeau de commandes ({@link FrozenInvoiceLine.gift}) — il fait partie de la clé. */
  readonly gift?: true;
}

/**
 * **Une ligne venue d'un complément** — de remplacement, ou d'un article en plus (`plan-prix-du-remplacement.md`,
 * § 2.3 bis) : le complément, et la phrase qui nomme ce qu'il remplace. Une
 * ligne à geste commercial aussi, qu'un complément ou le bon même la porte. La
 * remise de plafond, elle, reste une remise de document (BG-20) sous la clé
 * `substitutionCeilingKey` du complément.
 */
export interface InvoiceLineSubstitution {
  /** Le numéro du complément (CMD-…), ou de la commande dont le bon porte le geste. */
  readonly supplementReference: string;
  /** « Remplacement de 10 × Croissant (CMD-1042) », « Complément de … », « Geste commercial sur … ». */
  readonly phrase: string;
}

/** Une ligne de livraison de la facture — une par mode présent dans le cycle. */
export interface InvoiceDeliveryLine {
  readonly mode: FrozenDeliveryVatMode;
  readonly amountCents: number;
}

/** La facture, calculée en une fois sur l'agrégat (plan, D4). */
export interface Invoice {
  readonly lines: readonly InvoiceLine[];
  /** Σ `discountCents` des bons — la remise société. */
  readonly companyDiscountCents: number;
  /** Σ `voucherDiscountCents` des bons — le bon de fidélité. */
  readonly voucherDiscountCents: number;
  /** Σ `lateFeeCents` des bons. */
  readonly lateFeeCents: number;
  readonly deliveries: readonly InvoiceDeliveryLine[];
  readonly vat: InvoiceVatBreakdown;
  readonly totalCents: number;
}

/** L'arrondi de la TVA d'un taux, bons ventilés seulement. */
export interface VatRoundingGap {
  readonly rate: number;
  /** La TVA du taux dans la facture, moins celle qui revient aux bons non ventilés. */
  readonly invoiceVatCents: number;
  /** Σ des parts `vatShares` du taux. */
  readonly ordersVatCents: number;
  readonly gapCents: number;
}

/**
 * Un bon dont le total figé ne se recompose pas à partir de ses montants
 * (remise plafonnée à la passation, ou autre) — signalé, jamais corrigé.
 */
export interface InconsistentOrder {
  readonly reference: string;
  /** `Σ lineTotalCents − remises + port + surtaxe + vatCents`. */
  readonly recomposedTotalCents: number;
  readonly totalCents: number;
  /** Recomposé − figé. */
  readonly gapCents: number;
}

/**
 * Les écarts du §3.4 — arrondi de la TVA, TVA non ventilée, plus un troisième
 * quand un bon est incohérent — leur somme est la différence au centime.
 * L'arrondi des lignes n'en est plus un depuis F6 (2026-10-08) : le montant
 * d'une ligne est repris des bons, l'écart est nul par construction.
 */
export interface InvoiceGaps {
  readonly vatRounding: readonly VatRoundingGap[];
  readonly vatRoundingCents: number;
  readonly unventilatedVat: {
    readonly invoiceVatCents: number;
    readonly ordersVatCents: number;
    readonly gapCents: number;
  };
  /**
   * Le dernier terme : Σ des écarts des bons incohérents. Zéro quand tous
   * les bons se recomposent — les deux écarts de TVA suffisent alors.
   */
  readonly inconsistentOrdersCents: number;
  readonly totalCents: number;
}

/** Le dossier : la facture, et de combien elle s'écarte de ses bons. */
export interface InvoiceDossier {
  readonly invoice: Invoice;
  readonly ordersTotalCents: number;
  /** Total facture − Σ `totalCents` des bons. */
  readonly differenceCents: number;
  readonly gaps: InvoiceGaps;
  /** Les bons dont le total ne se recompose pas ; vide quand l'invariant du plan tient. */
  readonly inconsistentOrders: readonly InconsistentOrder[];
  /** Faux dès qu'un bon est incohérent : les trois écarts ne suffisent plus à expliquer la différence. */
  readonly threeGapInvariantHolds: boolean;
}

/**
 * **Le lieu d'un bon** (§3.2) : retrait au labo, ou adresse livrée, lu dans
 * les snapshots figés à la passation.
 */
export interface DossierOrderPlace {
  readonly method: "pickup" | "delivery";
  /** Le nom du point de retrait ou de l'adresse ; `null` sans nom. */
  readonly label: string | null;
  /** L'adresse sur une ligne ; `null` quand le bon n'en a figé aucune lisible. */
  readonly address: string | null;
}
