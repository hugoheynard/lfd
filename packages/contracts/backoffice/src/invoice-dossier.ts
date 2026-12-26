import type { StatementCycleView } from "./cycle-statement.js";
import type { SeparateOrderView } from "./invoice-separation.js";
import type { OrderSaleUnit, VatShareView } from "@lfd/contracts";

/**
 * **Le dossier de facturation simulé** — la facture calculée en une fois sur
 * les bons d'un payeur et d'un cycle, les bons tels que figés, et les écarts
 * qui séparent l'une des autres (plan
 * `documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md`).
 *
 * Ce n'est pas une facture émise : aucun numéro, aucune mention, rien n'est
 * prélevé sur sa base. Tous les montants en centimes.
 *
 * ⚠️ Des interfaces seulement, comme `cycle-statement.ts` : le serveur ne lit
 * à l'exécution que `statementPeriodSchema`. Le `?periodClosesAt=` du
 * dossier est celui du relevé : la même période (R5).
 */

/** Le mode de TVA du port : taux normal, ou au prorata des marchandises. */
export type InvoiceDeliveryVatModeView = "standard" | "follows_goods";

/** Les unités admises sur une ligne de facture (UN/ECE Rec 20). */
export type InvoiceUnitCodeView = "H87" | "KGM";

/** Pourquoi la facture de ce dossier ne pourrait pas être émise — un manque, nommé. */
export interface InvoiceIssuanceBlockerView {
  readonly code:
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
  /** Rédigé par le domaine, pour du personnel : le manque et le geste. */
  readonly message: string;
}

/** Une ligne de facture : un produit, dans une unité, à un prix, à un taux. */
export interface InvoiceDossierLineView {
  readonly sku: string;
  /** Prix unitaire HT en millicentimes (10⁻⁵ €), figé sur les bons. */
  readonly unitPriceMillicents: number;
  /** `5.5`, normalisé. */
  readonly vatRate: number;
  readonly label: string;
  /** « vendu aussi sous… ». */
  readonly otherLabels: readonly string[];
  /**
   * La promotion « dans le prix affiché » qui a fait ce prix, comme la facture
   * émise l'imprime sous la désignation : le prix brut HT avant elle, et ses
   * noms. Absente : aucune, ou elle ne se chiffre pas honnêtement.
   */
  readonly priceDiscount?: {
    readonly grossUnitPriceMillicents: number;
    readonly labels: readonly string[];
  };
  /** L'unité de la quantité (UN/ECE Rec 20) : `H87` (pièce) ou `KGM` (vente au poids). */
  readonly unitCode: InvoiceUnitCodeView;
  /**
   * La quantité en millièmes de l'unité : pièces × 1 000, ou des grammes en
   * `KGM` — un seul sens (plan `vente-au-poids.md`, § 3 bis). Remplace
   * `quantity` (des pièces), retiré le 2026-10-29.
   */
  readonly quantityThousandths: number;
  /** Σ `lineTotalCents` des bons de la clé — repris, pas recalculé (F6, 2026-10-08). */
  readonly amountCents: number;
  /** Σ `lineTotalCents` des bons de la clé — égal à `amountCents` depuis F6. */
  readonly ordersLineTotalCents: number;
  readonly firstDeliveryDate: string | null;
  readonly lastDeliveryDate: string | null;
  /** Le cadeau de commandes, à 0 € : la facture le dit « Offert ». Absent : une ligne payée. */
  readonly gift?: true;
}

/** La part d'une remise ou d'un frais sur un taux. `key` nomme sa nature. */
export interface InvoiceDossierVatPartView {
  readonly key: string;
  readonly amountCents: number;
}

/** Un taux de la facture : sa base, ses remises, ses frais, sa TVA. */
export interface InvoiceDossierVatCategoryView {
  readonly rate: number;
  readonly goodsHtCents: number;
  readonly allowances: readonly InvoiceDossierVatPartView[];
  readonly charges: readonly InvoiceDossierVatPartView[];
  readonly taxableBaseCents: number;
  /** `arrondi(base imposable × taux)`, sur la base arrondie. */
  readonly vatCents: number;
}

/** La ventilation de la facture par taux. */
export interface InvoiceDossierVatView {
  readonly categories: readonly InvoiceDossierVatCategoryView[];
  readonly goodsHtCents: number;
  readonly allowancesCents: number;
  readonly chargesCents: number;
  readonly taxableBaseCents: number;
  readonly vatCents: number;
  readonly totalCents: number;
}

/** La facture, calculée en une fois. */
export interface InvoiceDossierInvoiceView {
  readonly lines: readonly InvoiceDossierLineView[];
  readonly companyDiscountCents: number;
  readonly voucherDiscountCents: number;
  readonly lateFeeCents: number;
  readonly deliveries: readonly {
    readonly mode: InvoiceDeliveryVatModeView;
    readonly amountCents: number;
  }[];
  readonly vat: InvoiceDossierVatView;
  readonly totalCents: number;
}

/** Une ligne de bon, figée. */
export interface InvoiceDossierOrderLineView {
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly unitPriceMillicents: number;
  /** Le `Decimal(5,2)` du bon, tel quel. */
  readonly vatRate: string;
  /** Des pièces, ou des grammes si `saleUnit = weight`. */
  readonly quantity: number;
  /** L'unité figée sur la ligne de bon ou de BL. */
  readonly saleUnit: OrderSaleUnit;
  readonly lineTotalCents: number;
}

/** Le lieu d'un bon : retrait au labo, ou adresse livrée, figés à la passation. */
export interface InvoiceDossierPlaceView {
  readonly method: "pickup" | "delivery";
  readonly label: string | null;
  /** L'adresse sur une ligne ; `null` quand le bon n'en a figé aucune lisible. */
  readonly address: string | null;
}

/**
 * Un fait de la frise d'un bon (DF3). `handed_over` = retiré au comptoir ;
 * `handed_over_at_door` = remis au client à la porte ; `deposited` = déposé
 * sans personne ; `departed` = parti en tournée ; `brought_back` = rapporté ;
 * `replaced` = remis dans une tournée après un retour.
 */
export interface InvoiceDossierHistoryEventView {
  readonly kind:
    "handed_over" | "handed_over_at_door" | "deposited" | "departed" | "brought_back" | "replaced";
  /** ISO. */
  readonly at: string;
  /** `AAAA-MM-JJ` de la tournée, pour un fait de livraison. */
  readonly serviceDay: string | null;
  /** `scan`, `manual` ou `deposit`, pour un fait de retrait. */
  readonly via: "scan" | "manual" | "deposit" | null;
  /**
   * Un retrait **enregistré après coup** par la comptabilité (rattrapage) :
   * quand il l'a été, pourquoi, et si l'heure du retrait est connue — sinon
   * `at` est l'instant de l'enregistrement (au comptoir) ou du départ de la
   * tournée (à l'arrêt). `null` : gravé à l'instant du geste, ou fait de
   * livraison.
   */
  readonly afterTheFact: InvoiceDossierAfterTheFactView | null;
}

/** La marque d'un retrait enregistré après coup, dans la frise du dossier. */
export interface InvoiceDossierAfterTheFactView {
  /** ISO — l'instant de l'enregistrement. */
  readonly recordedAt: string;
  /** Le motif en toutes lettres. */
  readonly reason: string;
  /**
   * Faux : « heure non connue » — `at` est l'instant de l'enregistrement au
   * comptoir, celui du départ de la tournée pour un arrêt constaté.
   */
  readonly timeKnown: boolean;
}

/** Un bon du dossier, montants tels que figés. */
export interface InvoiceDossierOrderView {
  /** Le numéro de commande. */
  readonly reference: string;
  /**
   * ISO — la passation. Elle ne range PAS le bon dans le cycle : depuis ZL
   * (2026-10-22), l'appartenance suit la facture (jour de réception).
   */
  readonly placedAt: string;
  /** `AAAA-MM-JJ`, ou `null`. */
  readonly requestedDeliveryDate: string | null;
  readonly lines: readonly InvoiceDossierOrderLineView[];
  readonly discountCents: number;
  readonly voucherDiscountCents: number;
  readonly deliveryFeeCents: number;
  /** `null` = bon d'avant le réglage, taxé au taux normal. */
  readonly deliveryVatMode: InvoiceDeliveryVatModeView | null;
  readonly lateFeeCents: number;
  readonly lateFeeVatRate: number | null;
  /** `null` = « TVA non ventilée » (bon d'avant le 2026-09-07). */
  readonly vatShares: readonly VatShareView[] | null;
  readonly vatCents: number;
  readonly totalCents: number;
  readonly place: InvoiceDossierPlaceView;
  /** La frise retrait / livraison, du plus ancien au plus récent. */
  readonly history: readonly InvoiceDossierHistoryEventView[];
  /**
   * Le jour de la tournée qui l'a livré à la porte — la date réelle d'un bon
   * rapporté puis replacé. `null` au comptoir, ou pas encore livré.
   */
  readonly actualDeliveryDay: string | null;
  /**
   * Vrai : la facture émise du cycle porte ce bon, annulé depuis. Il reste au
   * dossier ; l'avoir reste à émettre (« Annulé après facturation »).
   */
  readonly cancelledAfterInvoicing: boolean;
}

/** Un bon dont le total figé ne se recompose pas à partir de ses montants. */
export interface InvoiceDossierInconsistentOrderView {
  readonly reference: string;
  readonly recomposedTotalCents: number;
  readonly totalCents: number;
  /** Recomposé − figé : le quatrième terme des écarts. */
  readonly gapCents: number;
}

/**
 * Les écarts entre la facture et la somme des bons ; leur somme est la
 * différence. Plus d'arrondi des lignes depuis F6 (2026-10-08) : le montant
 * d'une ligne est repris des bons.
 */
export interface InvoiceDossierGapsView {
  readonly vatRounding: readonly {
    readonly rate: number;
    readonly invoiceVatCents: number;
    readonly ordersVatCents: number;
    readonly gapCents: number;
  }[];
  readonly vatRoundingCents: number;
  readonly unventilatedVat: {
    readonly invoiceVatCents: number;
    readonly ordersVatCents: number;
    readonly gapCents: number;
  };
  /** Σ des écarts des bons incohérents ; `0` quand tous se recomposent. */
  readonly inconsistentOrdersCents: number;
  readonly totalCents: number;
}

/**
 * **Une des factures du cycle**, avec ses seuls bons : un payeur en a plusieurs
 * quand une commande est facturée à part, ou sous deux engagements.
 */
export interface InvoiceDossierBillView {
  /** Unique dans le dossier. */
  readonly key: string;
  /** Le numéro de la facture émise ; `null` : elle est à venir. */
  readonly number: string | null;
  /** La commande qu'elle porte à part ; absent : la facture habituelle du client. */
  readonly separateOrder?: SeparateOrderView;
  /** Le numéro d'engagement d'une facture à venir (organisme public) ; `null` sans. */
  readonly commitmentNumber: string | null;
  /** Les numéros de ses bons. */
  readonly orderReferences: readonly string[];
  readonly invoice: InvoiceDossierInvoiceView;
  readonly ordersTotalCents: number;
  /** Total de cette facture − Σ de ses bons. */
  readonly differenceCents: number;
  readonly gaps: InvoiceDossierGapsView;
  readonly inconsistentOrders: readonly InvoiceDossierInconsistentOrderView[];
}

/** Le dossier d'un payeur pour un cycle. */
export interface InvoiceDossierView {
  readonly companyId: string;
  readonly companyName: string;
  readonly cycle: StatementCycleView;
  /** Le périmètre du relevé, en toutes lettres. */
  readonly scope: string;
  /** Références des bons facturés sans AUCUN fait de retrait — à voir en premier. */
  readonly neverHandedOver: readonly string[];
  /**
   * Les factures du cycle, l'habituelle d'abord : chacune calcule sa TVA. Vide
   * sans bon ; absent d'une réponse d'avant ce champ.
   */
  readonly invoices?: readonly InvoiceDossierBillView[];
  /** Σ TTC des {@link invoices} ; absent d'une réponse d'avant ce champ. */
  readonly invoicesTotalCents?: number;
  /**
   * Tous les bons en UNE facture, comme si le payeur n'en avait qu'une.
   *
   * @deprecated lire {@link invoices} ; servi pour un écran d'avant ce champ,
   *   comme `differenceCents` et `gaps`.
   */
  readonly invoice: InvoiceDossierInvoiceView;
  readonly orders: readonly InvoiceDossierOrderView[];
  readonly ordersTotalCents: number;
  /** Total facture − Σ total des bons. */
  readonly differenceCents: number;
  readonly gaps: InvoiceDossierGapsView;
  readonly inconsistentOrders: readonly InvoiceDossierInconsistentOrderView[];
  /** Faux dès qu'un bon est incohérent : la différence a un quatrième terme. */
  readonly threeGapInvariantHolds: boolean;
  /**
   * Bons dont la livraison demandée tombe hors de la période où ils ont été
   * passés — signalés, pas retirés.
   */
  readonly outsidePeriodOrders: readonly {
    readonly reference: string;
    readonly requestedDeliveryDate: string;
  }[];
  /** Références des bons sans date demandée. */
  readonly ordersWithoutDate: readonly string[];
  /**
   * Ce qui empêcherait d'émettre la facture de ce payeur aujourd'hui (plan
   * `facture-emise.md`) — vendeur, mentions, acheteur. Vide
   * quand rien ne manque. Rien n'est émis ici : c'est un signalement.
   */
  readonly issuanceBlockers: readonly InvoiceIssuanceBlockerView[];
}
