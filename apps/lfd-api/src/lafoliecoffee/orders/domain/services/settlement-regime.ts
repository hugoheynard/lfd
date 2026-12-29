import { IN_HOUSE_OFFER_NATURE, type PaymentStatus, type SettlementRegime } from "@lfd/contracts";

import type { IntendedSettlement } from "../value-objects/intended-settlement.js";
import type { SettlementVenue } from "../value-objects/settlement-venue.js";

const DUE: ReadonlySet<PaymentStatus> = new Set<PaymentStatus>(["pending", "failed"]);

/**
 * **Le régime de règlement d'une commande**, nommé une fois.
 *
 * - `account` — passée **au compte** d'un pro : rien n'est encaissé à la
 *   passation, la commande est prélevée en fin de cycle ;
 * - `due` — un règlement par carte est attendu (`pending`) ou à reprendre
 *   (`failed`) ;
 * - `paid` — encaissé par carte (`refunded` en descend : il a été payé) ;
 *   Une commande à total nul l'est aussi quand elle a été VOULUE au compte à
 *   sa passation (`intended_settlement = 'account'`) : une vente ramenée à
 *   zéro par une remise reste une vente, facturée et pointée ;
 * - `free` — total nul, rien à régler, et pas voulue au compte (choix de la
 *   carte, ou commande d'avant la colonne) ;
 * - `offered` — offerte par l'équipe (`offer_nature` posée) : son total est nul
 *   comme `free`, mais c'est une décision tracée, pas un panier tombé à zéro ;
 * - `in_house` — une commande interne d'un de nos restaurants (`offer_nature`
 *   = `in_house`) : une offre sans offrant, qui se comporte comme `offered`
 *   partout où l'argent est jugé, et se dit « Commande interne » ;
 * - `shop_till`, `shop_till_prepaid`, `third_party_app` — notée au comptoir
 *   pour un particulier, réglée hors de chez nous : à la caisse de la boutique
 *   au retrait, déjà à la caisse de la boutique, ou par une application tierce ;
 * - `billed_outside` — facturée hors de l'application, sans rien dire du paiement.
 *   Le `paymentStatus` de ces quatre-là est `not_required`, comme une commande au compte :
 *   c'est le LIEU (`settlement_venue`, figé en base à la passation) qui la
 *   distingue, il prime sur tout sauf l'offre, et chaque lieu est son régime
 *   ({@link regimeOfVenue}, exhaustif : un lieu de plus ne compile pas tant
 *   qu'il n'a pas le sien).
 *
 * Pourquoi c'est une DÉDUCTION : `not_required` n'est écrit
 * que par `Order.deferPayment()` à la passation, et aucune écriture postérieure
 * ne part de `not_required` (`PAID_FROM`, `FAILED_FROM`, `UNSETTLED` de
 * `PrismaOrderRepository` ne partent que de `pending`/`failed`). Le total, lui,
 * est réécrit par une modification depuis le 2026-10-23 (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») — mais la révision refuse de faire
 * passer une commande de `account` à `free` ou l'inverse (`revisionOf`,
 * vérifié le 2026-10-23). Le régime est donc figé dès la passation, et le
 * recalculer rend toujours la même valeur.
 *
 * Un particulier n'est jamais `account` : la boutique publique ne diffère le
 * règlement que sur un total nul (`PlaceShopOrderHandler.settle`, vérifié le
 * 2026-10-08).
 *
 * 🔴 Le critère SQL de l'assiette du prélèvement
 * (`accounting/infrastructure/billable-order-criterion.ts`,
 * `accountOrderWhere`) est la TRADUCTION de `account` ici. Les deux changent
 * ensemble.
 *
 * Le type vit dans le contrat (`settlementRegimeSchema`) : la fiche le porte.
 */
export function settlementRegimeOf(
  paymentStatus: PaymentStatus,
  totalCents: number,
  venue: SettlementVenue | null,
  offer: OfferMark,
  intended: IntendedSettlement | null,
): SettlementRegime {
  if (offer === IN_HOUSE_OFFER_NATURE) {
    return "in_house";
  }
  if (offer) {
    return "offered";
  }
  if (venue !== null) {
    return regimeOfVenue(venue);
  }
  if (paymentStatus === "not_required") {
    return totalCents > 0 || intended === "account" ? "account" : "free";
  }
  return DUE.has(paymentStatus) ? "due" : "paid";
}

/** Le régime d'un lieu hors de chez nous : un par lieu, sans défaut. */
function regimeOfVenue(venue: SettlementVenue): SettlementRegime {
  switch (venue) {
    case "shop_till":
      return "shop_till";
    case "shop_till_prepaid":
      return "shop_till_prepaid";
    case "third_party_app":
      return "third_party_app";
    case "billed_outside":
      return "billed_outside";
  }
}

/**
 * **Ce que le régime sait de l'offre** : aucune (`false`), une offre de
 * l'équipe (`true`), ou une commande interne (`"in_house"`). Un appelant qui
 * ne lit que la présence d'une offre passe un booléen : il ne distingue pas
 * la commande interne, et n'en a pas besoin pour juger l'argent.
 */
export type OfferMark = boolean | typeof IN_HOUSE_OFFER_NATURE;

/** La marque d'offre d'une ligne, lue sur sa nature (`offer_nature`). */
export function offerMarkOf(offerNature: string | null): OfferMark {
  if (offerNature === IN_HOUSE_OFFER_NATURE) {
    return IN_HOUSE_OFFER_NATURE;
  }
  return offerNature !== null;
}

/** Le régime ne demande et n'encaisse rien parce que la commande est offerte, ou interne. */
export function isOfferRegime(
  regime: SettlementRegime,
): regime is "offered" | typeof IN_HOUSE_OFFER_NATURE {
  return regime === "offered" || regime === IN_HOUSE_OFFER_NATURE;
}
