import type {
  BudgetCommitmentView,
  CustomerOrderView,
  CartAdjustment,
  FulfillmentWindow,
} from '@lfd/contracts';
import type { CompanyOrderAuthorView, CompanyOrderSiteView } from '@lfd/shop-contracts';
import { isSettled } from '@lfd/contracts/shop-values';

import { formatWindow } from '../format-hour';
import { orderGiftsOf, withoutGifts } from '../shop/gift-lines';
import { discountLinesOf, type HistoryDiscountLine } from './order-discount-lines';
import { ticketOf, type OrderTicket } from './order-ticket';

/**
 * **Ce que l'écran des commandes lit** — les modèles de vue, et leur fabrication
 * depuis `CustomerOrderView`.
 *
 * 🔴 Ils venaient d'un fichier de maquette : deux suivis et six lignes
 * d'historique écrits en dur, avec leurs références, leurs montants et leurs
 * horaires. L'écran montrait donc les commandes de personne.
 *
 * ## Les horodatages d'étape, depuis le 2026-09-07
 *
 * ⚠️ **Ce paragraphe disait le contraire jusqu'à cette date**, et il faut le
 * citer plutôt que le faire disparaître :
 *
 * > « Le modèle porte des statuts, pas l'heure de chacun : rien ne dit à quelle
 * > heure une commande est entrée au fournil. »
 *
 * C'était **vrai** quand ça a été écrit : seules la passation et la remise
 * étaient datées, et l'écran affichait donc deux étapes sur quatre sans heure
 * — honnêtement, parce qu'une heure plausible aurait été une heure fausse.
 *
 * Le contexte `production` a produit les deux qui manquaient, et ce sont de
 * vrais instants constatés, pas des dérivations : `confirmedAt` est l'heure de
 * la **clôture du plan du soir**, `readyAt` celle du **colisage** au fournil.
 * Les deux arrivent au commerce par événement. Les quatre étapes sont donc
 * datées, et aucune ne l'est par supposition.
 *
 * ## Ce qui n'a toujours PAS de source
 *
 * - **Le coursier.** Ni son prénom ni son téléphone n'existent : la tournée de
 *   livraison n'est pas construite.
 * - **QUI a commandé.** `CustomerOrderView` porte l'auteur STAFF d'une saisie, jamais
 *   l'acheteur. La colonne est partie plutôt que de répéter le nom du compte à
 *   chaque ligne.
 *
 * La barre d'avancement, elle, reste : elle ne dit rien de plus que le statut,
 * elle le DESSINE. C'est une présentation, pas une affirmation.
 */

/**
 * **Une commande telle que la liste la rend** — la commande, plus son site et
 * son auteur quand la liste est celle d'une société
 * (`CompanyOrderListItemView`, `commandes-des-sites.md`).
 *
 * En perso (`GET /orders/mine`), le serveur ne rend ni l'un ni l'autre : `site`
 * vaut `null` (la commande est celle de la liste) et `author` aussi — on ne
 * fabrique pas un auteur que la réponse ne porte pas.
 */
export interface ListedOrder extends CustomerOrderView {
  readonly site: CompanyOrderSiteView | null;
  readonly author: CompanyOrderAuthorView | null;
}

/** Une commande perso, élevée au rang de ligne de liste — sans site ni auteur. */
export function listedOf(order: CustomerOrderView): ListedOrder {
  return { ...order, site: null, author: null };
}

/**
 * Ce que les fabriques de lignes lisent : une commande, avec son site et son
 * auteur QUAND la liste les porte. L'accueil et les suites passent une
 * `CustomerOrderView` nue, qui n'en dit rien.
 */
export type RowSource = CustomerOrderView & Partial<Pick<ListedOrder, 'site' | 'author'>>;

/** Une étape franchie, ou à franchir. */
export interface TrackStep {
  /** Le MÉTIER, jamais le logiciel : « au fournil », pas « PROCESSING ». */
  readonly label: string;
  /**
   * L'heure réelle, ou **vide** tant que l'étape n'a pas été franchie.
   *
   * Les quatre sont datables depuis le 2026-09-07. Une étape à venir reste sans
   * heure — c'est le seul cas de vide qui subsiste, et il dit quelque chose.
   */
  readonly at: string;
}

/** Le mode de service décide de la couleur de l'en-tête ET du pied de carte. */
export type TrackMode = 'pickup' | 'courier';

/** Une commande VIVANTE, celle qu'on suit. */
export interface TrackedOrder {
  /** L'identifiant SERVEUR — ce que l'écran du QR ouvrira. */
  readonly id: string;
  readonly reference: string;
  readonly mode: TrackMode;
  /** Le lieu ou l'adresse, tel qu'il s'écrit — « Retrait · Le Labo ». */
  readonly kind: string;
  readonly title: string;
  readonly sub: string;
  readonly total: number;
  /** `total` est HORS TAXE : un pro au compte (F5), cf. {@link amountOf}. */
  readonly pretax: boolean;
  /** Commande interne d'un de nos restaurants : la carte ne montre aucun montant. */
  readonly inHouse: boolean;
  /** Facturée hors de l'application : le serveur a tu nos montants, la carte dit ses mots. */
  readonly billedOutside: boolean;
  readonly pieces: number;
  /** L'avancement, de 0 à 100 — le statut, dessiné. */
  readonly percent: number;
  readonly steps: readonly TrackStep[];
  /** L'étape en cours, en partant de zéro. Avant elle, c'est fait. */
  readonly at: number;
  /** Retrait : le point choisi. Coursier : vide. */
  readonly pickup: string;
  readonly pickupNote: string;
  /** Le site de la commande, vu du compte principal ; vide sinon. */
  readonly site: string;
}

/**
 * L'état d'une commande, réduit à ce que l'écran distingue.
 *
 * 🔴 **Il en manquait deux, et le repli mentait.** `statusOf` rendait `ready`
 * pour tout ce qui n'était ni annulé, ni remis, ni en route : une commande
 * passée il y a dix minutes s'affichait donc « Prête » dans le tableau. Le
 * client lisait que son pain l'attendait alors que la nuit de fabrication
 * n'avait pas commencé.
 *
 * Ce n'était pas faux quand ça a été écrit — rien ne faisait avancer une
 * commande au-delà de `placed`, donc « prête » et « passée » se confondaient en
 * pratique. Le fournil a séparé les deux : la clôture du plan pose `confirmed`,
 * le colisage pose `ready`, et ces deux mots-là veulent maintenant dire quelque
 * chose de différent au client.
 *
 * Le client ne suit toujours pas une machine à états : `draft` n'atteint jamais
 * cet écran, et `in_production` garde son « en route » d'origine.
 */
export type OrderRowStatus =
  | 'received'
  | 'bakery'
  | 'ready'
  | 'route'
  | 'partlyDone'
  | 'partlyDelivered'
  | 'done'
  | 'delivered'
  | 'cancelled';

/**
 * La commande est-elle RETIRÉE ou LIVRÉE, en tout ou en partie
 * (`fulfilled` ou `partially_handed_over` au serveur) ? C'est la seule
 * condition d'un signalement de problème (plan
 * `documentation/demandes-client/demandes-clients.md`, §6.6).
 *
 * En partie depuis le plan E7 reliquat (L5c) : une partie est arrivée, elle
 * peut avoir un problème — le serveur l'accepte depuis L5a.
 */
export function isFulfilled(row: { readonly status: OrderRowStatus }): boolean {
  return (
    row.status === 'done' ||
    row.status === 'delivered' ||
    row.status === 'partlyDone' ||
    row.status === 'partlyDelivered'
  );
}

/** D'où la commande est entrée, quand ce n'est PAS l'app. */
export type OrderOrigin = '' | 'recurring' | 'phone';

/**
 * **Ce que dit l'origine d'une commande**, pour la pastille de l'historique
 * et la ligne « Origine » du détail. Elle vit dans le dictionnaire et non dans
 * la donnée : une commande porte un état, pas un mot — et le détail affichait
 * la valeur brute `phone` jusqu'au 2026-11-04. `phone` couvre toute commande
 * prise par l'équipe, au téléphone comme au comptoir.
 */
export function originLabelOf(
  origin: Exclude<OrderOrigin, ''>,
  copy: { readonly originPhone: string; readonly originRecurring: string },
): string {
  return origin === 'phone' ? copy.originPhone : copy.originRecurring;
}

/**
 * Comment la commande est réglée, lu sur le VRAI règlement.
 *
 * - `account` — portée au compte (ou gratuite) : la facture du mois la porte ;
 * - `card` — encaissée par carte (une remboursée en reste une) ;
 * - `due` — passée par carte, paiement pas encore abouti ;
 * - `refused` — passée par carte, paiement refusé par la banque ;
 * - `shop_till` — notée par l'équipe, à régler à la caisse de la boutique au
 *   retrait : jamais « réglée », notre système ne sait pas qu'elle l'est ;
 * - `shop_till_prepaid` — déjà réglée à la caisse de la boutique : rien au retrait ;
 * - `third_party_app` — réglée par une application tierce ;
 * - `billed_outside` — facturée par l'organisateur d'un événement : rien n'est dit
 *   du paiement ;
 * - `in_house` — commande interne d'un de nos restaurants : ni facturée, ni réglée ;
 * - `offline` — un régime que cet écran ne connaît pas encore (servi par une API
 *   plus récente) : un mot neutre, jamais « réglée par carte » ni « au compte ».
 *
 * ⚠️ Ce type disait « il n'y a QUE deux états » jusqu'au 2026-10-09, et
 * l'étiquette « Réglée · CB » se lisait sur le régime : une commande carte
 * jamais payée s'affichait réglée (plan
 * `documentation/commandes/reglement/commande-carte-reglee.md`, §2.4). Les deux derniers
 * se règlent depuis l'écran de règlement de la même commande ; le serveur
 * annule celles qui restent en l'air.
 */
export type OrderPayment =
  | 'account'
  | 'card'
  | 'due'
  | 'refused'
  | 'shop_till'
  | 'shop_till_prepaid'
  | 'third_party_app'
  | 'billed_outside'
  | 'in_house'
  | 'offline';

/**
 * Ce que Stripe a rendu sur la commande (lot R1 du plan
 * `facture-carte-et-remboursements.md`). Lu sur `paymentStatus` et le
 * cumul RÉUSSI, jamais sur le régime : une commande remboursée reste « réglée
 * par carte ».
 */
export type OrderRefund =
  | { readonly kind: 'none' }
  | { readonly kind: 'full' }
  | { readonly kind: 'partial'; readonly refundedCents: number };

/** Un article offert avec la commande. */
export interface HistoryGift {
  readonly name: string;
  readonly quantity: number;
}

/** Une commande PASSÉE, telle que le tableau la compare. */
export interface HistoryOrder {
  /**
   * L'identifiant SERVEUR — celui que les routes attendent.
   *
   * La `reference` est ce qu'on MONTRE ; elle ne nomme rien pour l'API. Sans
   * lui, le bouton du bon de commande n'avait rien à demander.
   */
  readonly id: string;
  readonly reference: string;
  readonly date: string;
  readonly mode: string;
  readonly slot: string;
  /** Les pièces commandées, sans celles de {@link gifts}. */
  readonly pieces: number;
  /** Ce qui a été offert avec la commande ; absent sans cadeau. */
  readonly gifts?: readonly HistoryGift[];
  readonly total: number;
  /** `total` est HORS TAXE : un pro au compte (F5), cf. {@link amountOf}. */
  readonly pretax: boolean;
  /** La part HT du bon de fidélité imputée, en centimes ; `0` sans bon. */
  readonly voucherDiscountCents: number;
  /**
   * La remise de retrait quand une ligne en était exclue — absente sinon,
   * comme `pickupDiscountBase` dans la commande relue.
   */
  readonly pickupDiscount?: HistoryPickupDiscount;
  /** Une ligne par remise quand la commande en porte plusieurs — alors sans `pickupDiscount`. */
  readonly discountLines?: readonly HistoryDiscountLine[];
  readonly status: OrderRowStatus;
  readonly payment: OrderPayment;
  readonly refund: OrderRefund;
  readonly origin: OrderOrigin;
  /**
   * Le ticket d'une commande composée en TTC (particulier) — absent pour un
   * pro, dont le tiroir garde son affichage.
   */
  readonly ticket?: OrderTicket;
  /** La maison de l'espace courant — elle situe la personne, pas la ligne. */
  readonly org: string;
  /**
   * Le site de la commande — `null` quand c'est la société listée elle-même.
   * La colonne « Site » nomme alors {@link org}.
   */
  readonly site: string | null;
  /** « passée par Prénom N. » / « par l'équipe » ; vide quand la liste ne le dit pas. */
  readonly author: string;
  /** Le bon de commande d'un organisme public ; absent pour toute autre commande. */
  readonly budgetCommitment?: BudgetCommitmentView;
  /** La référence de commande du client ; absente quand la commande n'en porte pas. */
  readonly externalOrderNumber?: string;
  /**
   * La commande dont la facture à part porte celle-ci : elle-même, ou celle
   * dont elle est le complément ou le reliquat. Absente : la facture habituelle.
   */
  readonly separateInvoice?: { readonly orderNumber: string };
}

/**
 * **La remise de retrait d'une commande qui excluait des lignes**, figée à la
 * passation (plan `remise-retrait-par-clientele-et-exclusions`, lot C).
 */
export interface HistoryPickupDiscount {
  /** L'ajustement appliqué ; `null` sur une commande qui ne l'a pas gardé. */
  readonly adjustment: CartAdjustment | null;
  /** La remise, HT, en centimes — le repli quand l'ajustement manque. */
  readonly discountCents: number;
  /** L'assiette, en centimes, dans l'unité de {@link eligiblePretax}. */
  readonly eligibleCents: number;
  /** Vrai quand l'assiette est HT : pro au compte, ou TTC non scellé. */
  readonly eligiblePretax: boolean;
  /** Les articles que la remise ne couvrait pas, dans l'ordre des lignes. */
  readonly excludedNames: readonly string[];
}

/** Ce que les libellés du domaine ne portent pas : les mots de l'écran. */
export interface RowCopy {
  readonly pickup: string;
  readonly delivery: string;
  readonly stepPlaced: string;
  readonly stepBakery: string;
  readonly stepReady: string;
  readonly stepHandedPickup: string;
  readonly stepHandedDelivery: string;
  readonly stepPartlyHandedPickup: string;
  readonly stepPartlyHandedDelivery: string;
  readonly qrReady: string;
  readonly noWindow: string;
  /** « avant » — le mot devant une échéance. */
  readonly before: string;
  /** `{name}` : l'auteur figé de la commande. */
  readonly authorCustomer: string;
  readonly authorTeam: string;
}

/**
 * Les mots de `ClientCopy.orders` en {@link RowCopy}.
 *
 * 🔴 La table de correspondance vivait dans `commandes-page`, et l'accueil en
 * aurait fait une seconde copie le jour où il a montré les mêmes cartes
 * (2026-09-20). Neuf champs recopiés à la main dans deux écrans dérivent : un
 * libellé d'étape renommé d'un côté laisse l'autre dire l'ancien mot, et rien
 * ne le signale — ni le typecheck, ni un test, seulement deux écrans côte à
 * côte.
 *
 * ⚠️ Le paramètre est décrit par sa FORME et non par `ClientCopy` : ce fichier
 * ne dépend que des contrats, et lui faire connaître le dictionnaire de l'app
 * le rendrait inutilisable ailleurs pour un gain nul.
 */
export function rowCopyOf(copy: {
  readonly modePickup: string;
  readonly modeDelivery: string;
  readonly stepPlaced: string;
  readonly stepBakery: string;
  readonly stepReady: string;
  readonly stepHandedPickup: string;
  readonly stepHandedDelivery: string;
  readonly stepPartlyHandedPickup: string;
  readonly stepPartlyHandedDelivery: string;
  readonly qrReady: string;
  readonly noWindow: string;
  readonly before: string;
  readonly authorCustomer: string;
  readonly authorTeam: string;
}): RowCopy {
  return {
    pickup: copy.modePickup,
    delivery: copy.modeDelivery,
    stepPlaced: copy.stepPlaced,
    stepBakery: copy.stepBakery,
    stepReady: copy.stepReady,
    stepHandedPickup: copy.stepHandedPickup,
    stepHandedDelivery: copy.stepHandedDelivery,
    stepPartlyHandedPickup: copy.stepPartlyHandedPickup,
    stepPartlyHandedDelivery: copy.stepPartlyHandedDelivery,
    qrReady: copy.qrReady,
    noWindow: copy.noWindow,
    before: copy.before,
    authorCustomer: copy.authorCustomer,
    authorTeam: copy.authorTeam,
  };
}

/**
 * Les quatre étapes, dans l'ordre où le pain les franchit.
 *
 * 🔴 **`ready` y manquait**, et le défaut se voyait à l'écran : une commande
 * dont le bac était fait retombait sur le `?? 0` de l'appelant, donc s'affichait
 * à « commande passée ». Le client voyait sa commande reculer de deux crans au
 * moment précis où elle avançait le plus.
 *
 * La table est désormais **exhaustive sur les statuts que cet écran voit** :
 * `draft` ne l'atteint jamais et `cancelled` a son propre traitement. Le repli
 * de l'appelant ne couvre donc plus rien de réel — il reste comme filet pour un
 * statut ajouté demain, pas comme mécanisme.
 *
 * `partially_handed_over` (plan E7 reliquat, L5c) est à la dernière étape,
 * mais EN COURS : une partie est retirée, le reste suit. Il retombait sur le
 * `?? 0` — la commande se lisait « panier validé » après son premier retrait.
 */
const STEP_OF_STATUS: Readonly<Record<string, number>> = {
  placed: 0,
  confirmed: 1,
  in_production: 1,
  ready: 2,
  partially_handed_over: 3,
  fulfilled: 3,
};

/** Les étapes du suivi — l'avancement se dessine en fractions de ce nombre. */
const STEP_COUNT = 4;

/**
 * Une étape en cours compte pour moitié : la barre d'une commande en partie
 * retirée ne doit pas être pleine.
 */
const HALF_STEP = 0.5;

/**
 * Une commande est-elle encore VIVANTE ? Le suivi ne montre que celles-là.
 *
 * Une commande en partie retirée l'est (`partially_handed_over` n'est ni
 * `fulfilled` ni `cancelled`) : le reste est à venir, et son QR sert encore
 * au comptoir (L4c).
 *
 * 🔴 **Réglée, aussi** (`isSettled` du contrat). Une commande carte « À
 * régler » montrait sa carte de suivi et son QR de retrait (constaté en
 * production le 2026-10-09, plan
 * `documentation/commandes/reglement/commande-carte-reglee.md`) : elle reste dans la
 * liste, avec son étiquette et son bouton « Régler », pas dans le suivi.
 */
export function isLive(order: CustomerOrderView): boolean {
  return (
    order.status !== 'fulfilled' && order.status !== 'cancelled' && isSettled(order.paymentStatus)
  );
}

/** Le suivi d'une commande en cours. */
export function trackedOf(order: RowSource, copy: RowCopy): TrackedOrder {
  const at = STEP_OF_STATUS[order.status] ?? 0;
  const place = placeOf(order);
  return {
    id: order.id,
    reference: order.orderNumber,
    mode: order.fulfillmentMethod === 'pickup' ? 'pickup' : 'courier',
    kind: `${modeLabel(order, copy)} · ${place}`,
    title: order.requestedDeliveryDate ?? '',
    sub: windowOf(order, copy.before) || copy.noWindow,
    total: amountOf(order) / 100,
    pretax: order.settlement === 'account',
    inHouse: order.settlement === 'in_house',
    billedOutside: order.settlement === 'billed_outside',
    pieces: piecesOf(order),
    // Le statut, DESSINÉ : quatre étapes, donc un quart par étape franchie —
    // la dernière à moitié tant qu'un reste suit.
    percent: Math.round(((at + (isPartlyHanded(order) ? HALF_STEP : 1)) / STEP_COUNT) * 100),
    steps: stepsOf(order, copy),
    at,
    pickup: order.fulfillmentMethod === 'pickup' ? place : '',
    // Le QR n'est « prêt » que si le jeton existe VRAIMENT — il n'est émis que
    // pour les commandes en retrait.
    pickupNote: order.handoverToken === null ? '' : copy.qrReady,
    site: order.site?.name ?? '',
  };
}

/** Une ligne d'historique. */
export function historyRowOf(order: RowSource, org: string, copy: RowCopy): HistoryOrder {
  return {
    id: order.id,
    reference: order.orderNumber,
    date: order.requestedDeliveryDate ?? order.placedAt.slice(0, 10),
    mode: modeLabel(order, copy),
    slot: windowOf(order, copy.before),
    pieces: piecesOf(order),
    ...giftsFieldOf(order),
    total: amountOf(order) / 100,
    pretax: order.settlement === 'account',
    voucherDiscountCents: order.voucherDiscountCents,
    ...pickupDiscountOf(order),
    ...discountLinesOf(order),
    ...ticketFieldOf(order),
    status: statusOf(order),
    // Le régime calculé au serveur, pas une recopie du critère (F5) : `account`
    // = portée au compte, facturée en fin de mois ; `free` (total nul) gardait
    // déjà ce libellé. Tout le reste est passé par la carte.
    payment: paymentOf(order),
    refund: refundOf(order),
    origin: originOf(order),
    org,
    site: order.site?.name ?? null,
    author: authorOf(order.author ?? null, copy),
    ...(order.budgetCommitment === undefined ? {} : { budgetCommitment: order.budgetCommitment }),
    ...(order.externalOrderNumber === undefined
      ? {}
      : { externalOrderNumber: order.externalOrderNumber }),
    ...(order.separateInvoice === undefined ? {} : { separateInvoice: order.separateInvoice }),
  };
}

/**
 * L'assiette dans l'unité du total de la ligne (`amountOf`) : HT au compte,
 * TTC sinon — et HT quand le TTC n'a pas été scellé, ce que l'écran dit.
 */
function pickupDiscountOf(order: RowSource): { pickupDiscount?: HistoryPickupDiscount } {
  const base = order.pickupDiscountBase;
  // Plusieurs remises : leur somme sur l'union des lignes n'est l'assiette
  // d'aucune — `discountLinesOf` les dit une à une.
  if (base === undefined || (order.discounts?.length ?? 0) >= 2) {
    return {};
  }
  const pretax = order.settlement === 'account' || base.eligibleTtcCents === null;
  return {
    pickupDiscount: {
      adjustment: order.discountAdjustment,
      discountCents: order.discountCents,
      eligibleCents: pretax
        ? base.eligibleHtCents
        : (base.eligibleTtcCents ?? base.eligibleHtCents),
      eligiblePretax: pretax,
      // Un cadeau n'est pas « exclu » d'une remise : il n'a pas de prix.
      excludedNames: withoutGifts(order.lines)
        .filter((line) => line.pickupDiscountEligible === false)
        .map((line) => line.productName),
    },
  };
}

function giftsFieldOf(order: RowSource): { gifts?: readonly HistoryGift[] } {
  const gifts = orderGiftsOf(order).map((gift) => ({
    name: gift.productName,
    quantity: gift.quantity,
  }));
  return gifts.length === 0 ? {} : { gifts };
}

function ticketFieldOf(order: RowSource): { ticket?: OrderTicket } {
  const ticket = ticketOf(order);
  return ticket === null ? {} : { ticket };
}

/** Qui a passé la commande, dit avec les mots de l'écran — un fait figé (§7.6). */
function authorOf(author: CompanyOrderAuthorView | null, copy: RowCopy): string {
  if (author === null) {
    return '';
  }
  return author.kind === 'team'
    ? copy.authorTeam
    : copy.authorCustomer.replace('{name}', author.name);
}

/** Le règlement de la ligne : le régime d'abord, puis l'état réel de la carte. */
function paymentOf(order: CustomerOrderView): OrderPayment {
  // Le régime d'abord : un `paymentStatus` `not_required` se lirait « réglée ».
  // Une commande offerte se lit comme une commande à total nul : « Mes
  // commandes » ne liste que les commandes personnelles, et une commande
  // offerte à un particulier n'existe qu'avec le lot O7 de
  // `la-commande-offerte.md`, qui en dira le mot à l'écran.
  switch (order.settlement) {
    case 'shop_till':
    case 'shop_till_prepaid':
    case 'third_party_app':
    case 'billed_outside':
    case 'in_house':
      return order.settlement;
    case 'account':
    case 'free':
    case 'offered':
      return 'account';
    case 'paid':
    case 'due':
      return cardPaymentOf(order);
    default:
      // Un régime servi par une API plus récente que ce front : jamais la carte
      // ni le compte (HT), qui affirmeraient un règlement qu'on ne connaît pas.
      return 'offline';
  }
}

/** Réglée, ou réglée puis remboursée : l'étiquette dit la carte, `refundOf` dit le remboursement. */
function cardPaymentOf(order: CustomerOrderView): OrderPayment {
  if (isSettled(order.paymentStatus) || order.paymentStatus === 'refunded') {
    return 'card';
  }
  return order.paymentStatus === 'failed' ? 'refused' : 'due';
}

/**
 * **Le montant que la commande montre** : le TTC, sauf pour un pro au compte,
 * qui ne lit que le HT — celui que le serveur a calculé (`pretaxCents`, plan
 * L6), lu tel quel. Sa TVA se
 * calcule une fois sur la facture du mois, et un TTC par commande la
 * contredirait de quelques centimes (plan `bons-et-facture-concordants`, F5).
 */
function amountOf(order: CustomerOrderView): number {
  return order.settlement === 'account' ? order.pretaxCents : order.totalCents;
}

/** `refunded` fait foi pour « en totalité » ; un cumul positif sans lui est partiel. */
function refundOf(order: CustomerOrderView): OrderRefund {
  if (order.paymentStatus === 'refunded') {
    return { kind: 'full' };
  }
  return order.refundedCents > 0
    ? { kind: 'partial', refundedCents: order.refundedCents }
    : { kind: 'none' };
}

/**
 * Les quatre étapes, **toutes datées par un fait constaté**.
 *
 * Chacune tire son heure de l'instant que le contexte responsable a gravé, et
 * d'aucune autre source : la passation du commerce, la clôture du plan et le
 * colisage du fournil, la remise au comptoir. Aucune n'est déduite d'une autre,
 * donc aucune ne peut mentir sur l'ordre — si le fournil n'a rien constaté,
 * l'étape reste vide plutôt que d'emprunter l'heure de sa voisine.
 */
function stepsOf(order: CustomerOrderView, copy: RowCopy): readonly TrackStep[] {
  const handed = handedStepOf(order, copy);
  return [
    { label: copy.stepPlaced, at: hour(order.placedAt) },
    { label: copy.stepBakery, at: hourOrNothing(order.confirmedAt) },
    { label: copy.stepReady, at: hourOrNothing(order.readyAt) },
    { label: handed, at: hourOrNothing(order.handedOverAt) },
  ];
}

/** Le mot de la dernière étape : en partie tant qu'un reste suit (L5c). */
function handedStepOf(order: CustomerOrderView, copy: RowCopy): string {
  const pickup = order.fulfillmentMethod === 'pickup';
  if (isPartlyHanded(order)) {
    return pickup ? copy.stepPartlyHandedPickup : copy.stepPartlyHandedDelivery;
  }
  return pickup ? copy.stepHandedPickup : copy.stepHandedDelivery;
}

/** Une partie retirée ou livrée, le reste à venir (plan E7 reliquat). */
function isPartlyHanded(order: CustomerOrderView): boolean {
  return order.status === 'partially_handed_over';
}

/**
 * Le statut du domaine, traduit en ce que le client comprend.
 *
 * ⚠️ **Aucun repli implicite.** Chaque statut que cet écran peut voir a sa
 * branche ; ce qui reste — `draft`, qui n'arrive jamais jusqu'ici — retombe sur
 * « reçue », l'affirmation la plus faible. Un repli sur « prête » était le
 * défaut d'origine : le mot le plus engageant était celui qu'on disait quand on
 * ne savait pas.
 */
function statusOf(order: CustomerOrderView): OrderRowStatus {
  if (order.status === 'cancelled') {
    return 'cancelled';
  }
  if (order.status === 'fulfilled') {
    return order.fulfillmentMethod === 'pickup' ? 'done' : 'delivered';
  }
  if (isPartlyHanded(order)) {
    return order.fulfillmentMethod === 'pickup' ? 'partlyDone' : 'partlyDelivered';
  }
  if (order.status === 'in_production') {
    return 'route';
  }
  if (order.status === 'ready') {
    return 'ready';
  }
  return order.status === 'confirmed' ? 'bakery' : 'received';
}

function originOf(order: CustomerOrderView): OrderOrigin {
  if (order.origin === 'recurring') {
    return 'recurring';
  }
  return order.origin === 'back_office' ? 'phone' : '';
}

/**
 * Le nombre de pièces : la somme des quantités, pas le nombre de lignes. Une
 * ligne au poids compte pour une, jamais pour ses grammes (P4). Une ligne
 * offerte n'est pas commandée : elle se dit à part.
 */
function piecesOf(order: CustomerOrderView): number {
  return withoutGifts(order.lines).reduce(
    (total, line) => total + (line.saleUnit === 'weight' ? 1 : line.quantity),
    0,
  );
}

function modeLabel(order: CustomerOrderView, copy: RowCopy): string {
  return order.fulfillmentMethod === 'pickup' ? copy.pickup : copy.delivery;
}

/** Le lieu figé sur la commande — jamais le réglage d'aujourd'hui. */
/**
 * Le lieu, tel que la commande l'a FIGÉ — le point de retrait, ou la ville
 * livrée. Exporté pour la même raison que `windowOf` : l'accueil et le suivi
 * nomment le même endroit, et deux dérivations finiraient par diverger.
 */
export function placeOf(order: CustomerOrderView): string {
  const snapshot =
    order.fulfillmentMethod === 'pickup' ? order.pickupAddress : order.deliveryAddress;
  if (snapshot === null) {
    return '';
  }
  return snapshot.label.trim() === '' ? snapshot.ville : snapshot.label;
}

/**
 * La tranche demandée, ou vide — un client peut n'en vouloir aucune.
 *
 * Exportée : l'accueil connecté annonce la même tranche que le suivi, et deux
 * façons de la mettre en forme finiraient par se contredire sur l'écran qui la
 * lit le moins.
 */
export function windowOf(order: CustomerOrderView, before: string): string {
  const window: FulfillmentWindow | null = order.fulfillment.window.value;
  if (window === null) {
    return '';
  }
  // Une échéance (CA-D2) se lit « avant 6 h », jamais l'heure seule.
  return formatWindow(window.start, window.end, before);
}

/** L'heure d'un instant qui peut ne pas exister — l'étape est alors à venir. */
function hourOrNothing(iso: string | null): string {
  return iso === null ? '' : hour(iso);
}

/** `HH:MM` d'un instant ISO, dans le fuseau du lecteur. */
function hour(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Une commande interne d'un de nos restaurants ne montre AUCUN montant — ni
 * prix, ni remise, ni total (décidé par Hugo le 2026-11-27) : le bon et la
 * feuille le font déjà au serveur (`isPricedPaper`). Une commande facturée hors
 * de l'application non plus : le serveur sert des zéros (`customerReadsAmounts`).
 * Lu sur le régime figé à la passation, comme `paymentOf`.
 */
export function isUnpriced(order: { readonly payment: OrderPayment }): boolean {
  return order.payment === 'in_house' || order.payment === 'billed_outside';
}
