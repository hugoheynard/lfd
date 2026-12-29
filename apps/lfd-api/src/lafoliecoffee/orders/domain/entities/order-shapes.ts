import type { OrderGiftLine } from "../value-objects/gift-line.js";
import type { AppliedBasketDiscount } from "./order-basket-discounts.js";
import type {
  BillingAddressPayload,
  // Aliasé : `OrderFulfillmentInput` désigne déjà ici le mode + les adresses.
  // Deux « fulfillment » dans le même fichier finiraient par se confondre.
  OrderFulfillment as AgreedFulfillment,
  CartAdjustment,
  DeliveryVatMode,
  FulfillmentMethod,
  PickupSnapshot,
  LateFeeAdjustment,
  ContentLocale,
  OrderClientele,
  PaymentStatus,
  SalesTermsDocument,
} from "@lfd/contracts";
import type { VatShare } from "@lfd/money";

import type { FixedCustomerCancellation } from "../../cancellation/domain/services/customer-cancellation-window.js";
import type { IntendedSettlement } from "../value-objects/intended-settlement.js";
import type { SettlementVenue } from "../value-objects/settlement-venue.js";
import type { FrozenDiscountTerms } from "../services/frozen-discount-terms.js";
import type { FreeDelivery } from "../value-objects/free-delivery.js";
import type { PromotionBuyerKind } from "../../../promotions/domain/promotion-targeting.js";
import type { OrderBuyerKind } from "../value-objects/order-buyer-kind.js";
import type { OrderLineInput, OrderLineSnapshot } from "../value-objects/order-line.js";
import type { OrderLocale } from "../value-objects/order-locale.js";
import type { OrderOffer, OrderOfferReason } from "../value-objects/order-offer.js";
import type { OrderRateAmounts } from "../value-objects/order-rate-amounts.js";
import type { OrderVatMethod } from "../value-objects/order-vat-method.js";
import type {
  OrderEntryOrigin,
  OrderEntryShortcut,
  OrderSupply,
} from "../value-objects/order-supply.js";

// Les formes d'entrée et de sortie de l'agrégat `Order` — sorties de `order.ts`
// pour le garder lisible, réexportées par lui : on les importe d'où l'on veut.

/** Acheminement demandé : coursier (zone + adresse libre) OU retrait (point figé). */
/** Un libellé de remise figé, trois langues sans trou. */
export interface OrderDiscountLabel {
  readonly fr: string;
  readonly en: string;
  readonly it: string;
}

/**
 * **La remise qui ramène un complément au prix de l'article remplacé**
 * (`le-pointage-et-les-rattrapages.md`) — son montant HT, que
 * `priceBasket` décide sur le verdict du plafond, et son libellé figé. Elle
 * n'a pas de promotion : sa trace est le remplacement.
 */
export interface CeilingDiscount {
  readonly cents: number;
  readonly label: OrderDiscountLabel;
}

/**
 * **Une remise de panier cumulée**, telle que la composition la retient (plan
 * des promotions, § 18.6, lot M7) — dans l'ordre d'application. L'agrégat
 * rejoue la chaîne et en fige les montants ; il ne reçoit que la trace.
 */
export interface DraftBasketDiscount {
  readonly promotionId: string;
  readonly adjustment: CartAdjustment;
  /** Le libellé dans l'audience de l'acheteur, figé tel quel. */
  readonly label: OrderDiscountLabel | null;
  /** Les indices, dans `DraftOrderInput.lines`, des lignes qu'elle couvre. */
  readonly coveredLines: readonly number[];
  /** Ses termes figés (plan des remises acquises, § 10.3) ; `null` = inconnus. */
  readonly terms: FrozenDiscountTerms | null;
}

export interface OrderFulfillmentInput {
  readonly method: FulfillmentMethod;
  readonly deliveryZoneId: string | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  /**
   * L'adresse du CARNET dont vient `deliveryAddress`, ou `null` si elle a été
   * dictée à la volée. Le snapshot reste ce qui est livré ; le lien sert à
   * relire ce que l'adresse dit AUJOURD'HUI — consignes, procédure, GPS —
   * sur la feuille de route (`preparer-la-tournee.md`, lot 1).
   *
   * L'appelant ne la passe qu'après l'avoir lue sous le mur de la société
   * (`DeliveryDefaults.bookAddressId`) ; l'agrégat refuse, lui, un lien sans
   * société ou hors coursier.
   */
  readonly deliveryAddressId: string | null;
  /** Le point figé, avec le site qui remet (`siteId`, lot S2) quand il est connu. */
  readonly pickupAddress: PickupSnapshot | null;
}

/**
 * Le bon de fidélité nommé à la commande, tel que la fidélité l'a lu : son
 * identifiant et sa **valeur faciale** — HT pour une commande `line_ht`, TTC
 * pour une commande `exact_ht` (plan du centime, § 10 Q2). Ce qu'il impute se
 * décide ici.
 */
export interface OrderVoucher {
  readonly id: string;
  readonly valueCents: number;
}

/**
 * Le principal de la société qui commande, **copié à la passation**
 * (`plan-notifications-sous-comptes.md`, §2, Q1) : qui prévenir, et s'il voit
 * le montant. Un suivi ouvert ou fermé ensuite ne change rien à la commande.
 */
export interface OrderPrincipal {
  readonly companyId: string;
  /** Le site suivait `billing` ou `pricing` à la passation. */
  readonly seesAmount: boolean;
}

/** Ce qu'il faut pour **composer** une commande (prix/frais déjà résolus serveur). */
export interface DraftOrderInput {
  readonly companyId: string | null;
  /**
   * Le PAYEUR résolu à la passation (`orderPayerOf`, `sous-comptes.md`
   * §2.3) : le principal d'un site qui suit `billing`, sinon la société.
   * `null` sans société — l'agrégat refuse un payeur sans elle.
   */
  readonly billedCompanyId: string | null;
  /** Le principal copié (`orderPrincipalOf`), ou `null` : pas de principal, ou pas de société. */
  readonly principal: OrderPrincipal | null;
  /** Au nom de qui — toujours un client, même quand l'équipe saisit pour lui. */
  readonly placedByUserId: string;
  /** Qui l'a saisie chez LFC, ou `null` quand le client a commandé seul. */
  readonly placedByStaffId: string | null;
  /** Sans compte ou reconnu, posé par la route (cf. `OrderBuyerKind`). */
  readonly buyerKind: OrderBuyerKind;
  /**
   * Le public des promotions, quand la saisie d'une fiche par l'équipe l'a
   * établi (cf. `promotionBuyerKindOf`) ; absent = la porte.
   */
  readonly promotionBuyerKind?: PromotionBuyerKind;
  readonly fulfillment: OrderFulfillmentInput;
  /**
   * L'acheminement **convenu** — tranche, contact, signature — déjà figé avec sa
   * provenance. L'agrégat ne le recalcule pas : c'est une décision prise à la
   * frontière (le réglage du client y entre), pas un invariant de la commande.
   * Il le porte et le rend, pour qu'aucune relecture ultérieure n'aille
   * réinterroger un réglage qui aura bougé.
   */
  readonly agreed: AgreedFulfillment;
  readonly requestedDeliveryDate: Date | null;
  readonly note: string;
  /**
   * La **version du catalogue** sous laquelle ces lignes ont été résolues, ou
   * `null` si aucune n'a encore été posée.
   *
   * Répond à « d'où venaient ces articles », jamais à « quel prix » : le prix,
   * la TVA, le nom et la trace de résolution sont figés sur la ligne. `null` est
   * une réponse honnête — « on ne sait pas » —, pas un défaut à combler.
   */
  readonly catalogVersionId: string | null;
  readonly lines: readonly OrderLineInput[];
  /**
   * Remise (retrait) déjà résolue, en centimes, **dans l'unité de la méthode**
   * de la commande : HT pour `line_ht`, TTC pour `exact_ht` (plan du centime,
   * § 5) — l'agrégat rejoue l'ajustement dans cette unité et compare.
   */
  readonly discountCents: number;
  /** L'ajustement qui l'a produite (taux ou montant), ou `null` si aucune. */
  readonly discountAdjustment: CartAdjustment | null;
  /**
   * Le libellé de la promotion panier qui l'a produite, dans l'audience de
   * l'acheteur (L8b, § 15.8) — figé tel quel. Absent ou `null` : aucune
   * promotion, ou l'ancien chemin (la remise d'un site n'a pas de libellé).
   */
  readonly discountLabel?: OrderDiscountLabel | null;
  /**
   * L'identifiant de la promotion panier qui l'a produite (L9, § 13.8) —
   * figé, la révision le compare. Absent ou `null` : aucune promotion, ou
   * l'ancien chemin.
   */
  readonly discountPromotionId?: string | null;
  /**
   * Les termes figés de la remise unique (plan des remises acquises, § 10.3)
   * — ce que la révision rejouera. Absent ou `null` : inconnus, ou aucune
   * remise.
   */
  readonly discountTerms?: FrozenDiscountTerms | null;
  /**
   * **Plusieurs remises de panier** (lot M7, § 18.6), à partir de DEUX, dans
   * l'ordre d'application. Présente : `discountCents` est leur total (dans
   * l'unité de la méthode), `discountAdjustment` et `discountPromotionId`
   * valent `null` et `discountLabel` le libellé générique (arbitrage n° 1,
   * § 18.8) ; le drapeau d'éligibilité de chaque ligne est le OU des
   * couvertures. Absente : la remise unique d'hier, ou aucune.
   */
  readonly basketDiscounts?: readonly DraftBasketDiscount[] | undefined;
  /**
   * **La remise de plafond** d'un remplacement d'article
   * (`le-pointage-et-les-rattrapages.md`) : la dernière étape de la
   * chaîne, sur toutes les lignes, en HT. Présente, `discountCents` la compte ;
   * les champs de la remise unique ou `basketDiscounts` ne disent que les
   * remises de promotion. Une commande `line_ht` seulement. Absente : aucune.
   */
  readonly ceilingDiscount?: CeilingDiscount | undefined;
  /** Frais de livraison (zone) déjà résolus, dans l'unité de la méthode (cf. `discountCents`). */
  readonly deliveryFeeCents: number;
  /**
   * Le barème de zone qui l'a produit, ou `null` en retrait. Au franco, le
   * barème OFFERT : `deliveryFeeCents` vaut alors 0.
   */
  readonly deliveryFeeAdjustment: CartAdjustment | null;
  /**
   * **Le franco atteint** (doc `frais-et-livraison-offerte.md`) : le seuil
   * appliqué et ce que la livraison aurait coûté, ou `null` — pas de franco,
   * ou seuil manqué. Décidé par `priceBasket`, jamais par un appelant.
   */
  readonly freeDelivery: FreeDelivery | null;
  /**
   * **La surtaxe de commande tardive**, quand une dérogation a laissé passer.
   *
   * `0` = aucune, et c'est le cas de l'immense majorité des commandes. Elle
   * s'ajoute au panier comme les frais de zone et ne touche à AUCUN prix
   * d'article : les étages tarifaires répondent à ce qu'un article vaut, la
   * surtaxe à comment la commande a été passée.
   */
  readonly lateFeeCents: number;
  /** L'ajustement ET le taux qui l'ont produite, figés. `null` si aucune. */
  readonly lateFeeAdjustment: LateFeeAdjustment | null;
  /**
   * Le mode de TVA du port, lu au réglage par l'appelant (plan
   * `architecture-tva-des-frais-de-port.md`, V3). L'agrégat le passe au calcul et le
   * fige. Une révision recalcule la TVA mais reprend ce mode-ci, figé à la
   * passation (`OrderRevising`, plan de modification, M1, 2026-10-23) : la
   * commande garde le mode de sa passation.
   */
  readonly deliveryVatMode: DeliveryVatMode;
  /**
   * Le bon de fidélité, ou `null` (plan des points, lot C). Seulement pour une
   * commande personnelle : l'agrégat refuse un bon sur une commande de société.
   */
  readonly voucher: OrderVoucher | null;
  /**
   * Les CGV en vigueur pour l'audience qui a tarifé la commande, lues par
   * l'appelant (doc `legal/cgv-par-audience.md`, « La version sur la commande »). L'agrégat les
   * fige : une révision écrite demain ne réécrit pas ce que la commande portait.
   */
  readonly salesTerms: OrderSalesTerms;
  /**
   * La langue de la boutique quand le CLIENT a commandé (lot A3), ou `null` :
   * saisie du staff, ou boutique qui ne l'a pas envoyée. Jamais devinée.
   */
  readonly locale: OrderLocale | null;
  /**
   * Le motif d'une commande **offerte** par l'équipe, absent sinon. Présent,
   * l'agrégat compose la commande entière puis la ramène à zéro
   * (`offeredAmountsOf`). Une révision ne le lit pas sur la demande : elle le
   * relit sur la commande (`Order.recompose`).
   */
  readonly offer?: OrderOfferReason;
  /**
   * La ligne offerte que la composition garde — d'une commande révisée, ou de
   * l'origine d'un reliquat. À la passation en ligne, elle s'ajoute APRÈS la
   * composition (`Order.addGift`). Absente ou `null` : aucune.
   */
  readonly gift?: OrderGiftLine | null;
}

/**
 * **La commande qui donne sa facture à part** : elle-même (`own` — son
 * identifiant naît à l'écriture), ou la commande d'origine dont elle partage la
 * facture. Changée ensuite par son propre geste (`OrderInvoiceSeparation`).
 */
export type SeparateInvoiceMark =
  { readonly kind: "own" } | { readonly kind: "with"; readonly orderId: string };

/** État de la commande sérialisé pour la persistance — aucun type Prisma ici. */
export interface OrderToPlace {
  readonly companyId: string | null;
  /** Le payeur copié (cf. {@link DraftOrderInput.billedCompanyId}). */
  readonly billedCompanyId: string | null;
  /** Le principal copié (cf. {@link DraftOrderInput.principal}), `null` sans principal. */
  readonly principalCompanyId: string | null;
  /**
   * L'engagement budgétaire d'un payeur public (`Order.commitBudget`) ; deux
   * `null` sans engagement. Écrit par la passation seule : la révision ne le
   * relit ni ne l'écrit.
   */
  readonly budgetCommitmentNumber: string | null;
  readonly budgetCommitmentServiceCode: string | null;
  /**
   * La référence de commande donnée par le client (`Order.takeExternalOrderNumber`),
   * `null` sans référence. Écrite par la passation ; corrigée ensuite par son
   * propre geste (`OrderExternalOrderNumber`).
   */
  readonly externalOrderNumber: string | null;
  /** Sa facture à part ({@link SeparateInvoiceMark}) ; absente : la facture habituelle du client. */
  readonly separateInvoice?: SeparateInvoiceMark;
  /** `null` sans principal ; sinon s'il voit le montant (Q1). */
  readonly principalSeesAmount: boolean | null;
  /** Qui commande, déduit par l'agrégat — cf. `clienteleOf` dans `order-fulfillment.ts`. */
  readonly clientele: OrderClientele;
  readonly placedByUserId: string;
  /** Reçue par l'équipe sur un plan déjà arrêté (lot O3) — cf. `Order.receiveOffPlan`. */
  readonly placedOffPlan: boolean;
  /** D'où vient la marchandise, figé à la passation (cf. `OrderSupply`). */
  readonly supply: OrderSupply;
  /** La vitrine source d'une `shelf`, `null` sinon (cf. `OrderSupplyMark`). */
  readonly shelfSiteId: string | null;
  /** Le raccourci de saisie qui l'a posée, `null` sinon (cf. `OrderEntryShortcut`). */
  readonly entryShortcut: OrderEntryShortcut | null;
  /** D'où vient la saisie de l'équipe, `null` sinon (cf. `OrderEntryOrigin`). */
  readonly entryOrigin: OrderEntryOrigin | null;
  /** Le délai d'annulation figé à la passation, reporté par une révision (2026-10-26). */
  readonly customerCancellation: FixedCustomerCancellation;
  /**
   * Jusqu'à quand le particulier annule, déduit du délai figé ; `null` :
   * non figé, figé sans délai, ou commande sans date.
   */
  readonly customerCancellableUntil: Date | null;
  readonly placedByStaffId: string | null;
  readonly buyerKind: OrderBuyerKind;
  /** `orders.promotion_buyer_kind` — `null` : se lit avec `buyerKind`. */
  readonly promotionBuyerKind: PromotionBuyerKind | null;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly deliveryZoneId: string | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  /** Le lien vers le carnet (cf. {@link OrderFulfillmentInput.deliveryAddressId}). */
  readonly deliveryAddressId: string | null;
  readonly pickupAddress: PickupSnapshot | null;
  /** L'acheminement convenu, figé (cf. {@link DraftOrderInput.agreed}). */
  readonly agreed: AgreedFulfillment;
  readonly requestedDeliveryDate: Date | null;
  readonly note: string;
  readonly catalogVersionId: string | null;
  /** Comment les montants ont été composés — décidé à la passation, relu ensuite. */
  readonly vatMethod: OrderVatMethod;
  /** HT, comme `discountCents`, `deliveryFeeCents` et `voucherDiscountCents`. */
  readonly subtotalCents: number;
  readonly discountCents: number;
  /** Les TTC des termes d'une commande `exact_ht`, `null` pour `line_ht` (CHECK). */
  readonly discountTtcCents: number | null;
  readonly discountAdjustment: CartAdjustment | null;
  /** Cf. {@link DraftOrderInput.discountLabel} ; `null` = aucun. */
  readonly discountLabel: OrderDiscountLabel | null;
  /** Cf. {@link DraftOrderInput.discountPromotionId} ; `null` = aucune. */
  readonly discountPromotionId: string | null;
  /**
   * Les remises de panier, une par ligne `order_discounts` (plan des
   * promotions, § 18.2, M3) — Σ `amountCents` = `discountCents`, ce que le
   * déclencheur différé tient au COMMIT. Vide sans remise, ou à remise nulle.
   */
  readonly basketDiscounts: readonly AppliedBasketDiscount[];
  readonly deliveryFeeCents: number;
  readonly deliveryFeeTtcCents: number | null;
  readonly deliveryFeeAdjustment: CartAdjustment | null;
  /** Le franco figé (cf. {@link DraftOrderInput.freeDelivery}) ; `null` = aucun. */
  readonly freeDelivery: FreeDelivery | null;
  readonly lateFeeCents: number;
  readonly lateFeeAdjustment: LateFeeAdjustment | null;
  /** Le mode de TVA du port, figé (cf. {@link DraftOrderInput.deliveryVatMode}). */
  readonly deliveryVatMode: DeliveryVatMode;
  /** La part du bon réellement imputée, HT — `0` sans bon. */
  readonly voucherDiscountCents: number;
  /** La valeur faciale TTC imputée d'une commande `exact_ht`, `null` pour `line_ht`. */
  readonly voucherTtcCents: number | null;
  /** Le bon engagé, ou `null`. */
  readonly loyaltyVoucherId: string | null;
  readonly vatCents: number;
  /**
   * La TVA par taux, **figée comme le reste**. C'est ce qui permet au bon de
   * commande de détailler « dont TVA 5,5 % » sans rien recalculer.
   */
  readonly vatShares: readonly VatShare[];
  /** La part de chaque taux d'une commande `exact_ht`, `null` pour `line_ht`. */
  readonly ttcByRate: readonly OrderRateAmounts[] | null;
  readonly totalCents: number;
  /** Le motif et la valeur d'une commande offerte, `null` sinon. */
  readonly offer: OrderOffer | null;
  readonly paymentStatus: PaymentStatus;
  /** Où le règlement se fera hors de chez nous, `null` sinon (cf. `SettlementVenue`). */
  readonly settlementVenue: SettlementVenue | null;
  /** L'application tierce (`third_party_app` seulement, sinon trois `null`) : id, nom copié, référence. */
  readonly thirdPartyAppId: string | null;
  readonly thirdPartyAppName: string | null;
  readonly thirdPartyOrderReference: string | null;
  /** Le règlement voulu à la passation, `null` sinon (cf. `IntendedSettlement`). */
  readonly intendedSettlement: IntendedSettlement | null;
  /** Le port offert d'une commande issue d'un reliquat, ou posé par l'équipe ; il ne se retire pas. */
  readonly deliveryOffered: boolean;
  readonly stripePaymentIntentId: string | null;
  /** Les CGV figées (cf. {@link DraftOrderInput.salesTerms}). */
  readonly salesTerms: OrderSalesTerms;
  /** La langue de la passation (cf. {@link DraftOrderInput.locale}). */
  readonly locale: ContentLocale | null;
  readonly lines: readonly OrderLineSnapshot[];
  /** Le cadeau rangé à part (`order_gifts`) ; absent : aucun, ou une ligne marquée de `lines`. */
  readonly gift?: OrderGiftLine;
}

/**
 * **Les CGV qu'une commande porte** (C4) : le texte, sa révision et le PDF en
 * vigueur. `revision` et `fileId` sont `null` quand rien n'existait — des CGV
 * pro pas encore rédigées : le fait est enregistré tel quel.
 */
export interface OrderSalesTerms {
  readonly document: SalesTermsDocument;
  readonly revision: number | null;
  readonly fileId: string | null;
}
