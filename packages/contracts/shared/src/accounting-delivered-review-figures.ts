import type { SubstitutionPricing } from "./accounting-substitution.js";
import type { DeliveredReviewPricedGestureView } from "./accounting-delivered-review-gestures.js";
import type { OrderSaleUnit as SaleUnit } from "./order.js";

/**
 * Les montants HT de « Revoir le bon remis », tels que l'écran les écrit sans
 * calculer (`POST …/delivered-review/preview`, champ `figures`) : la facture
 * du mois les compte, le serveur les chiffre. Tout en centimes HT,
 * signés ; les prix unitaires en millicentimes HT.
 */

/** Un écart de quantité sur une ligne du bon : ce qui est vraiment parti. */
export interface DeliveredReviewQuantityEntryView {
  readonly kind: "quantity";
  readonly quantityBefore: number;
  readonly quantityAfter: number;
  readonly amountCents: number;
}

/** Des articles d'origine repris par un remplacement : ils ne sont plus facturés. */
export interface DeliveredReviewNotInvoicedEntryView {
  readonly kind: "not_invoiced";
  readonly quantity: number;
  readonly amountCents: number;
}

/**
 * Les remplaçants : en plus des originaux laissés au client
 * (`originalKept`), ou à la place des repris — au prix choisi.
 */
export interface DeliveredReviewReplacementEntryView {
  readonly kind: "replacement";
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  readonly quantity: number;
  readonly unitPriceMillicents: number;
  readonly originalKept: boolean;
  /** Le prix choisi pour des repris ; `null` pour des originaux laissés au client. */
  readonly pricing: SubstitutionPricing | null;
  readonly amountCents: number;
}

export type DeliveredReviewLedgerEntryView =
  | DeliveredReviewQuantityEntryView
  | DeliveredReviewNotInvoicedEntryView
  | DeliveredReviewReplacementEntryView;

/**
 * Les deux cartes « À quel prix facturer les remplaçants ? » : ce que
 * coûtaient les originaux manquants, et les remplaçants à leur prix.
 */
export interface DeliveredReviewReplacementPricesView {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  readonly quantity: number;
  readonly unitPriceMillicents: number;
  readonly originalKept: boolean;
  /** Les originaux repris ; 0 quand ils sont laissés au client. */
  readonly missingQuantity: number;
  /** Ce que coûtaient les originaux manquants : « le client paie pareil ». 0 s'ils sont laissés. */
  readonly asOrderedCents: number;
  /** Les remplaçants à leur propre prix. */
  readonly atReplacementPriceCents: number;
}

/** Un geste du bon, après la revue, et ce que sa ligne facture. */
export interface DeliveredReviewNoteGestureFiguresView extends DeliveredReviewPricedGestureView {
  /** Le montant HT de la ligne du bon : `quantity` au prix du geste ; 0 pour « offert ». */
  readonly amountCents: number;
}

/** Une ligne du bon remis, avec son prix et ce que la revue lui fait. */
export interface DeliveredReviewNoteLineFiguresView {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  /** La quantité du bon remis, avant la revue. */
  readonly quantity: number;
  /** Le commandé de l'article (toutes ses lignes sur la première, la sienne ensuite). */
  readonly orderedQuantity: number;
  /**
   * Un article payé ET offert : ses pièces offertes après la revue, comprises dans
   * `deliveredQuantity` ; aucun montant ne les compte. Absent sinon.
   */
  readonly offeredQuantity?: number;
  /** Ce qui est vraiment parti et reste facturé de l'article d'origine, après la revue. */
  readonly deliveredQuantity: number;
  /** Les manquants, DÉDUITS : `commandé − livré`. */
  readonly missingQuantity: number;
  /** Les manquants remplacés par un remplaçant repris ; 0 sans remplacement repris. */
  readonly replacedQuantity: number;
  /** Les manquants non livrés, sans remplaçant : `manquants − remplacés`. */
  readonly unreplacedQuantity: number;
  readonly unitPriceMillicents: number;
  /** La somme du `ledger`, des gestes (`gestureCents`) et des compléments ramenés (`movedGestureCents`) ; 0 pour une ligne inchangée. */
  readonly effectCents: number;
  readonly ledger: readonly DeliveredReviewLedgerEntryView[];
  readonly replacement: DeliveredReviewReplacementPricesView | null;
  /** @deprecated Le geste unique d'un complément ; n'est plus émis, lire `noteGestures`. */
  readonly gestureQuantity?: number;
  /** @deprecated Cf. `gestureQuantity`. */
  readonly chainUnitMillicents?: number | null;
  /** @deprecated Cf. `gestureQuantity`. */
  readonly gestureUnitMillicents?: number | null;
  /** Les gestes du bon sur cet article après la revue, dans l'ordre de leurs lignes ; `[]` sans geste. */
  readonly noteGestures?: readonly DeliveredReviewNoteGestureFiguresView[];
  /** Ce qui reste facturé au prix de la commande après la revue, et son montant HT. */
  readonly orderPriceQuantity?: number;
  readonly orderPriceCents?: number;
  /**
   * Ce que le CHANGEMENT des gestes fait à la facture, HT, signé : négatif
   * quand on en pose, positif quand on en retire, 0 quand ils ne bougent pas.
   */
  readonly gestureCents?: number;
  /**
   * Ce que les compléments ramenés facturaient de cet article, HT, en négatif :
   * ils ne le facturent plus. 0 sans complément ramené.
   */
  readonly movedGestureCents?: number;
}

/** Un article parti en plus, à son prix. */
export interface DeliveredReviewExtraFiguresView {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  readonly quantity: number;
  readonly unitPriceMillicents: number;
  readonly effectCents: number;
}

/** Un changement de la synthèse, dans l'ordre du bon puis des articles en plus. */
export type DeliveredReviewChangeView =
  | {
      readonly kind: "quantity";
      readonly sku: string;
      readonly productName: string;
      readonly quantityBefore: number;
      readonly quantityAfter: number;
      readonly amountCents: number;
    }
  /**
   * Un article remplacé, en UNE entrée : son livré et ses manquants déduits,
   * le remplaçant, et l'effet de toute sa ligne (livré compris) — jamais
   * d'entrée `quantity` à part pour lui.
   */
  | {
      readonly kind: "replacement";
      readonly sku: string;
      readonly productName: string;
      readonly orderedQuantity: number;
      readonly deliveredQuantity: number;
      /** Les manquants déduits, `commandé − livré`. */
      readonly missingQuantity: number;
      /** Les manquants remplacés ; 0 quand l'original est laissé au client. */
      readonly replacedQuantity: number;
      /** Les manquants non livrés, sans remplaçant. */
      readonly unreplacedQuantity: number;
      readonly originalKept: boolean;
      readonly replacementSku: string;
      readonly replacementName: string;
      readonly replacementQuantity: number;
      readonly amountCents: number;
    }
  | {
      readonly kind: "extra";
      readonly sku: string;
      readonly productName: string;
      readonly quantity: number;
      readonly amountCents: number;
    }
  /**
   * « Remise du client » : la part de l'écart que portent ses remises de
   * panier (et le plafond « au prix d'origine »), que la facture répartit par
   * taux, jamais par ligne — `remainderCents`, en dernier, quand il n'est pas nul.
   * `label` est la phrase à afficher telle quelle.
   */
  | {
      readonly kind: "customer_discount";
      readonly label: string;
      readonly amountCents: number;
    };

/** Les chiffres HT de la revue. */
export interface DeliveredReviewFiguresView {
  /**
   * Ce que la facture du mois compte de cette commande, HT, avant la revue : le
   * bon remis, et les compléments « geste » que la revue ramène.
   */
  readonly beforeCents: number;
  /** Après : le bon corrigé et remplacé, et les compléments que la revue écrit. */
  readonly afterCents: number;
  readonly diffCents: number;
  /**
   * La part de l'écart qu'aucune ligne ne porte : les remises de panier du bon
   * et des compléments (plafond « au prix d'origine » compris), réparties par
   * la facture par taux et jamais par ligne. `diffCents` = Σ effets + ceci.
   */
  readonly remainderCents: number;
  /**
   * « Geste commercial −X € HT » : la somme des `gestureCents` des lignes, déjà
   * comptée dans leurs effets. Absent d'un serveur plus ancien.
   */
  readonly gestureCents?: number;
  readonly lines: readonly DeliveredReviewNoteLineFiguresView[];
  readonly extras: readonly DeliveredReviewExtraFiguresView[];
  readonly changes: readonly DeliveredReviewChangeView[];
}
