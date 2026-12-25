import { z } from "zod";

import type { CartAdjustment } from "./cart-adjustment.js";
import type { DiscountLabelView } from "./discount-label.js";
import type { DeliveryVatMode } from "./order-delivery-vat.js";
import type { OrderDiscountView } from "./order-discount.js";
import type { QuotedGiftView } from "./order-gift.view.js";
import type { SignInOfferView } from "./promotion-offer.js";
import {
  orderContentShape,
  orderLineInputSchema,
  type OrderSaleUnit,
  type PickupDiscountBaseView,
} from "./order.js";

/**
 * **Ce que le panier de la boutique coûte**, demandé au serveur avant de
 * commander.
 *
 * ## Pourquoi une route de plus, et pas `POST /orders/quote`
 *
 * Le devis client exige un jeton : il rend un **prix négocié**, donc il se mure
 * comme la commande qui l'appliquerait. La boutique, elle, est **publique par
 * décision** — on visite d'abord, on s'identifie pour régler — et un prospect
 * sans compte doit voir sa vitrine et son total.
 *
 * Ouvrir le devis client aux anonymes aurait mêlé deux publics sur une route
 * murée. Ce contrat est donc le second chemin que
 * `shop-catalogue.controller.ts` annonçait, symétrique de `GET /shop/catalogue`.
 *
 * ## Ce qu'il répare
 *
 * Le panier faisait `prix × quantité` dans le navigateur, avec une remise et
 * des frais tirés d'une maquette. Trois conséquences, toutes fermées ici :
 *
 * 1. le jour où un **barème de volume** ouvert à tous existe, une
 *    multiplication rend un nombre plausible et faux ;
 * 2. la remise d'un point de retrait peut être un **montant** et pas seulement
 *    un pourcentage — le front ne savait pas la représenter ;
 * 3. la TVA et le total se calculaient deux fois, à deux endroits.
 *
 * 🔴 **Cette réponse est PUBLIQUE.** Elle dit ce qu'un visiteur paierait, donc
 * elle ne porte **aucune trace de résolution** : ni règle, ni libellé d'étage,
 * ni plancher. L'écart entre un tarif reçu et un tarif servi EST la
 * négociation — c'est la règle de tri de `ShopItemView`, et elle vaut ici.
 */

/**
 * Une ligne demandée : une référence du catalogue et sa quantité.
 *
 * C'est **la ligne de la commande** (`orderLineInputSchema`) — sa quantité, son
 * unité, sa borne — et non une jumelle : une
 * borne qui n'existerait qu'à la caisse laisserait chiffrer un panier qu'on
 * refuserait ensuite, et une borne qui n'existerait qu'au devis laisserait
 * entrer par la caisse ce qu'on avait interdit d'estimer.
 */
export const shopQuoteLineSchema = orderLineInputSchema;

/**
 * L'acheminement retenu, **ou son absence**.
 *
 * `null` est un état de plein droit, pas un trou : la boutique laisse composer
 * un panier avant d'avoir dit où l'on est servi. Le décompte est alors celui des
 * marchandises seules — ni remise, ni frais —, ce qui est exactement vrai.
 */
export const shopQuoteFulfillmentSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("pickup"),
    /**
     * `null` = aucun point choisi : le serveur applique `preselectedPickupId`
     * (le préféré, sinon le seul ouvert), et refuse en 409
     * (`orders.pickup.choice_required`) quand aucun ne s'impose (2026-10-15).
     */
    pickupAddressId: z.string().min(1).nullable(),
  }),
  z.object({
    method: z.literal("delivery"),
    /**
     * Le code postal livré, **et rien d'autre**. La zone s'en DÉDUIT côté
     * serveur : c'est une propriété de l'adresse, pas un choix, donc personne
     * ne peut annoncer un secteur moins cher que le sien.
     */
    codePostal: z.string().min(1).max(16),
  }),
]);

export const shopQuotePayloadSchema = z.object({
  /**
   * Bornées à cent lignes. Une route publique et non authentifiée qui résout
   * des prix est une surface de charge : le panier d'une boulangerie n'atteint
   * pas cent références, et refuser au-delà coûte moins qu'un plafond découvert
   * en production.
   */
  lines: z.array(shopQuoteLineSchema).min(1).max(100),
  fulfillment: shopQuoteFulfillmentSchema.nullable(),
  /**
   * Le bon de fidélité à déduire, pour que le devis et la commande concordent
   * (plan des points, lot C). Refusé sur la route anonyme — un bon appartient
   * à une personne — et sur un devis de société.
   */
  voucherId: z.string().min(1).optional(),
  /**
   * Le jour et le créneau choisis, **validés comme à la passation** (mêmes
   * champs de `orderContentShape`) : une promotion jugée « au créneau »
   * (`promotions.md`, § 2.18) se chiffre alors au panier comme à la caisse
   * (décision du 2026-10-31). Absents = devis sans créneau, rien n'est promis
   * sur un instant inconnu.
   */
  requestedDeliveryDate: orderContentShape.requestedDeliveryDate.optional(),
  requestedWindow: orderContentShape.requestedWindow,
});

export type ShopQuoteLinePayload = z.infer<typeof shopQuoteLineSchema>;
export type ShopQuoteFulfillment = z.infer<typeof shopQuoteFulfillmentSchema>;
export type ShopQuotePayload = z.infer<typeof shopQuotePayloadSchema>;

/** Une ligne tarifée, telle que le décompte la porte. */
export interface ShopQuoteLineView {
  readonly sku: string;
  /** Des pièces, ou des grammes si `saleUnit = weight`. */
  readonly quantity: number;
  readonly saleUnit: OrderSaleUnit;
  /** Le prix unitaire **HT en millicentimes**, résolu à CETTE quantité. */
  readonly unitPriceMillicents: number;
  /**
   * Le total **HT en centimes** de la ligne, arrondi **une fois**.
   *
   * Rendu par le serveur plutôt que laissé au front : c'est un montant, et le
   * recalculer à l'écran redonnerait deux règles d'arrondi pour un même nombre.
   */
  readonly lineTotalCents: number;
  /**
   * Le même total, **taxe comprise**, en centimes.
   *
   * 🔴 **Il ne se déduit pas à l'écran.** Un front qui ferait `HT × (1 + taux)`
   * poserait une seconde règle d'arrondi, et la ligne du panier cesserait de
   * valoir l'étiquette du rayon — qui, elle, passe par `ventilateVat`. Ce champ
   * EST cette ventilation, appliquée à la ligne seule.
   *
   * ⚠️ **La somme de ces montants ne fait PAS {@link ShopQuoteView.totalCents}**, et
   * ce n'est pas un défaut : la ventilation arrondit **une fois par taux** sur
   * l'assiette entière, comme une facture l'exige, et la remise comme le coursier
   * n'appartiennent à aucune ligne. Un écran qui additionnerait les lignes pour
   * retrouver le total afficherait un nombre que la caisse contredirait.
   */
  readonly lineTotalTtcCents: number;
  readonly vatRatePercent: number;
  /**
   * La ligne qu'une offre cadeau ajoutera à la commande, à 0 € — le client ne
   * l'a pas demandée (`plan-cadeaux-de-commande.md`). Absent sinon.
   */
  readonly gift?: true;
}

/** La TVA d'un taux, telle qu'une facture la porte. */
export interface ShopQuoteVatShare {
  readonly rate: number;
  readonly amountCents: number;
}

/**
 * Le décompte complet, **dans l'ordre d'une facture** — et calculé par la même
 * fonction que la commande (`ventilateVat`).
 *
 * Tous les montants sont en **centimes entiers**. Les prix unitaires restent en
 * millicentimes : un montant s'encaisse, un prix unitaire se dérive.
 */
export interface ShopQuoteView {
  readonly lines: readonly ShopQuoteLineView[];
  /** Le cadeau que la commande recevra, à part de `lines` ; absent sans cadeau. */
  readonly gifts?: readonly QuotedGiftView[];
  /** Les marchandises hors taxe, **avant** remise. */
  readonly subtotalHtCents: number;
  /** Le montant RETIRÉ, positif. Zéro en livraison — le coursier n'en ouvre pas. */
  readonly discountCents: number;
  /**
   * L'ajustement qui l'a produite, **pas un libellé**.
   *
   * Le front sait mettre en forme « −10 % » comme « −2,00 € » ; lui envoyer une
   * phrase toute faite aurait mis une décision d'affichage dans une réponse
   * d'API, et empêché de la traduire.
   */
  readonly discountAdjustment: CartAdjustment | null;
  /**
   * **Une entrée par remise de panier, dans l'ordre d'application** (plan
   * des promotions, § 18.6, lot M7) — présente seulement quand des
   * promotions panier cumulables en font naître PLUSIEURS ; leur somme est
   * `discountCents`, et `discountAdjustment` vaut alors `null`. Absente :
   * une remise au plus, que `discountCents` et `discountAdjustment` disent
   * comme hier. La forme est celle de la commande (`OrderDiscountView`) :
   * ce que le devis annonce est ce que la commande figera.
   */
  readonly discounts?: readonly OrderDiscountView[];
  /**
   * **Le nom de la remise unique**, quand une promotion la fait — le libellé
   * que la commande figera (`OrderView.discountLabel`). Décision du
   * 2026-11-01 : une remise se nomme par sa promotion même quand elle est
   * seule (« −20 % Folie Coffee »), comme chaque entrée de `discounts`.
   * **Absent** sans remise, quand `discounts` est présent, et pour une remise
   * de point de retrait d'avant les promotions : la boutique écrit alors la
   * phrase du point, comme hier.
   */
  readonly discountLabel?: DiscountLabelView;
  /**
   * L'assiette de la remise de retrait — **absente** sauf quand une remise
   * s'applique et qu'une ligne en est exclue (« remise retrait sur X €
   * éligibles »). `discountCents` est calculé sur `eligibleHtCents` : la
   * remise est un montant hors taxe, comme le reste du devis.
   * `eligibleTtcCents` y est toujours un nombre (le devis scelle un TTC par
   * ligne). Cf. {@link PickupDiscountBaseView}.
   */
  readonly pickupDiscountBase?: PickupDiscountBaseView;
  /**
   * La part du **bon de fidélité** imputée, HT, positive. Zéro sans bon. Elle
   * s'impute après la remise, sur les marchandises seules, comme à la commande.
   */
  readonly voucherDiscountCents: number;
  /** Les frais de coursier, HT. Zéro en retrait — et alors aucune ligne. */
  readonly deliveryFeeCents: number;
  /**
   * **La surtaxe de retard prévue**, HT, positive (plan
   * `documentation/pricing/centime-et-tva/le-prix-d-un-panier.md`, T1) — celle que
   * la passation facturerait maintenant à une société dont la dérogation à
   * l'heure limite est ouverte ; sa TVA est dans `vat`, et elle est comptée
   * dans `totalCents`. **Absente** à zéro : sans dérogation, sans réglage ou
   * réglage à 0 €, rien n'est dit (Hugo, 2026-11-03). Additive et facultative.
   */
  readonly lateFeeCents?: number;
  /**
   * Le mode de TVA du port que la passation appliquerait — le réglage courant
   * (plan `architecture-tva-des-frais-de-port.md`, V4). Présent même en retrait : il
   * dit la règle, pas un montant.
   */
  readonly deliveryVatMode: DeliveryVatMode;
  /** Une part par taux RÉELLEMENT présent, du plus bas au plus haut. */
  readonly vat: readonly ShopQuoteVatShare[];
  /**
   * **Le « Total HT »** que le bon imprimera, calculé au serveur par
   * `orderPretaxCents` sur les montants HT du devis (plan L6) — le total que
   * lit un pro au compte. Un écran le lit, il ne le recalcule pas.
   */
  readonly pretaxCents: number;
  /** Le total **TTC** — ce qui sera débité. */
  readonly totalCents: number;
  /**
   * Les lignes **retirées** du décompte parce que l'article ne se vend plus
   * dans l'unité du panier (pièce ↔ poids) — jamais converties
   * (`documentation/pricing/saisie/saisir-un-prix.md`, § 3).
   * **Absente** quand rien n'est retiré, comme `pickupDiscountBase`. La
   * boutique dit au client de l'ajouter de nouveau.
   */
  readonly removedLines?: readonly ShopQuoteRemovedLineView[];
  /**
   * **Une promotion réservée aux inscrits toucherait ce panier** (plan des
   * promotions, § 8, lot L10) — servi au seul devis ANONYME : la boutique
   * dit « Vous avez un compte ? Connectez-vous pour profiter de −20 % ».
   * Jamais appliquée sans connexion, et jamais tirée de l'adresse saisie :
   * la boutique ne révèle pas qu'une adresse a un compte (Hugo, 2026-10-30).
   * **Absente** sinon.
   */
  readonly signInOffer?: SignInOfferView;
  /**
   * **Les remises à heures qui ont pris fin aujourd'hui** et qui auraient
   * touché ce panier (`documentation/promotions/promotions.md`, § 2.18)
   * : un panier affiché à 18 h 59 et relu à 19 h dit « La
   * remise « X » a pris fin à 19 h » plutôt qu'un total qui change sans
   * explication. **Absente** sinon.
   */
  readonly endedDiscounts?: readonly ShopQuoteEndedDiscountView[];
  /**
   * **Ce que ce décompte attend encore pour être le prix de la commande**
   * (plan `documentation/pricing/centime-et-tva/le-prix-d-un-panier.md`,
   * § 2.5, lot L2) : `fulfillment` — aucun acheminement, donc ni remise ni
   * frais ; `window` — une promotion « au créneau » n'a pas pu être
   * jugée faute de créneau. Le total reste servi, et il est exact pour ce que
   * le panier dit ; il n'est pas encore celui de la commande. **Absente**
   * quand rien n'attend — additive et facultative : une boutique qui ne la
   * lit pas affiche ce qu'elle affichait.
   */
  readonly awaiting?: readonly ShopQuoteAwaiting[];
  /**
   * **La livraison offerte** (doc `documentation/livraisons/frais-et-livraison-offerte.md`,
   * 1c) — le seuil du franco de la zone, et où en est le panier :
   * `offered`, la livraison est offerte (`deliveryFeeCents` vaut alors 0 ;
   * l'écran dit « Coursier offert », sans montant — Hugo, 2026-11-05) ;
   * `short`, « Plus que X € pour la livraison offerte ».
   *
   * 🔴 **Servi par le serveur, jamais recalculé à l'écran** : la base du
   * seuil (marchandises HT après remises, avant le bon) n'existe qu'au calcul
   * du panier. Le manque est **HT**, comme le seuil (Hugo,
   * 2026-11-05). **Absente** en retrait, sans acheminement, sans seuil réglé,
   * et quand la livraison ne coûte déjà rien.
   */
  readonly freeDelivery?: ShopQuoteFreeDeliveryView;
}

/**
 * Le franco vu du panier : offert (« Coursier offert », sans montant — Hugo,
 * 2026-11-05), ou ce qu'il manque pour l'atteindre. Le seuil retenu est le
 * plus favorable entre le franco de la route et les promotions « Sur la
 * livraison » qui admettent l'appelant (`frais-et-livraison-offerte.md`).
 */
export type ShopQuoteFreeDeliveryView =
  | {
      readonly status: "offered";
      /**
       * Le libellé de la promotion qui offre la livraison, dans l'audience de
       * l'appelant (« Livraison offerte — client fidèle ») ; **absent** quand
       * c'est le franco de la route. Servi seulement à l'appelant que la
       * promotion admet : le devis est calculé sur ses faits.
       */
      readonly label?: DiscountLabelView;
    }
  | {
      readonly status: "short";
      /** Ce qu'il manque pour atteindre le seuil, HT, en centimes, strictement positif. */
      readonly remainingCents: number;
      /**
       * Le même manque en TTC « environ » (Hugo, 2026-11-05) — particulier
       * (commande `exact_ht`) seulement, absent pour un pro ou sans
       * marchandise au panier : `ceil(manque × TTC/HT des marchandises déjà
       * au panier)`, arrondi au centime supérieur.
       */
      readonly remainingTtcCents?: number;
    };

/** Ce qu'un décompte partiel attend : l'acheminement, le créneau. */
export type ShopQuoteAwaiting = "fulfillment" | "window";

/** Une remise à heures finie : son libellé et l'heure de sa fin (`HH:MM`, Paris). */
export interface ShopQuoteEndedDiscountView {
  readonly label: DiscountLabelView;
  readonly endedAt: string;
}

/** Une ligne que le devis a retirée, et ce que l'article est devenu. */
export interface ShopQuoteRemovedLineView {
  readonly sku: string;
  /** Le nom de l'article, tel que le rayon le montre. */
  readonly name: string;
  /** `sale_unit_changed` : l'article se vend désormais dans une autre unité. */
  readonly reason: "sale_unit_changed";
  /** L'unité dans laquelle il se vend désormais. */
  readonly saleUnit: OrderSaleUnit;
}

/**
 * Le décompte d'un client **connecté** (`POST /shop/quote/mine`) : celui de la
 * vitrine, plus ce que la commande rapporterait en points.
 *
 * Le devis anonyme ne porte pas la clé — absente, pas nulle : c'est un contrat
 * servi, et sa forme est gardée par l'e2e `shop-quote` (plan des points, E1.2).
 */
export interface MyShopQuoteView extends ShopQuoteView {
  /**
   * Les points que cette commande rapporterait, calculés par la même règle que
   * le crédit (`earningFor`). `null` quand elle ne rapporterait rien : programme
   * fermé au public, espace société, assiette vide.
   */
  readonly loyaltyPointsToEarn: number | null;
  /**
   * La **baisse de TTC réellement obtenue** par le bon, en centimes : le total
   * sans le bon moins le total avec, les deux ventilés par `ventilateVat`.
   * Zéro sans bon.
   *
   * 🔴 **Il ne se déduit pas à l'écran.** Un bon de 5,00 € HT sur du 5,5 % baisse
   * le total de 5,28 € ; sur un panier à deux taux, la baisse dépend de la
   * répartition au prorata et des arrondis par taux — refaire la ventilation
   * au front, c'est une seconde règle d'arrondi (plan des points, E2.1).
   */
  readonly voucherTotalEffectCents: number;
  /**
   * **Ce qui restera du bon après imputation**, HT, en centimes : sa valeur
   * moins la part imputée (plan L6). `null` sans bon, ou quand le bon est
   * entièrement imputé. Calculé au serveur, qui connaît la valeur du bon.
   */
  readonly voucherRemainderCents: number | null;
}
