import { formatAdjustmentValue } from '../pricing/price-alteration.model';

import type {
  CartAdjustment,
  CustomerOrderView,
  FulfillmentMethod,
  LateFeeAdjustment,
  OrderStatus,
  PaymentStatus,
  SettlementRegime,
} from '@lfd/contracts';
import type { FoldBadgeVariant } from 'fold-ng';

/**
 * Le **vocabulaire d'une commande** — libellés et tons, en un seul endroit.
 *
 * Partagé client ↔ commercial **délibérément** : quand le client appelle en
 * disant « ma commande est en production », le commercial doit lire exactement
 * le même mot sur son écran. Deux tables de libellés, c'est deux vocabulaires
 * qui divergent au premier ajout de statut, et une conversation qui ne se
 * raccroche à rien.
 *
 * Le **ton** suit le sens, pas l'esthétique : `alert` est réservé à ce qui a
 * échoué (annulée, paiement refusé), `warning` à ce qui attend une action, et
 * `success` à ce qui est acquis. Un écran tout en couleur ne hiérarchise plus.
 */

interface Labelled {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

/** Avancement de **production** — où en est la commande dans l'atelier. */
const STATUS: Readonly<Record<OrderStatus, Labelled>> = {
  draft: { label: 'Brouillon', variant: 'neutral' },
  placed: { label: 'Passée', variant: 'info' },
  confirmed: { label: 'Confirmée', variant: 'info' },
  in_production: { label: 'En production', variant: 'warning' },
  // `success` et non `warning` : pour l'atelier, `ready` CLÔT la boucle — la
  // fabrication est faite, ce qui reste est le déplacement du client ou du
  // coursier, pas une action de la maison. Ce qui distingue « Prête » de
  // « Livrée » est le libellé, pas la couleur.
  ready: { label: 'Prête', variant: 'success' },
  // Plan E7 reliquat : `warning`, un reste attend encore son retrait.
  partially_handed_over: { label: 'En partie retirée', variant: 'warning' },
  fulfilled: { label: 'Livrée', variant: 'success' },
  cancelled: { label: 'Annulée', variant: 'alert' },
  // Le client n'est pas venu : une commande à régler en boutique, close sans
  // retrait. `alert`, comme une annulée : rien n'est parti.
  no_show: { label: 'Non retirée', variant: 'alert' },
};

/**
 * État du **règlement** — découplé de l'avancement de production. `not_required`
 * ne veut pas dire « gratuite » mais « facturée sur terme » : le libellé le dit,
 * sans quoi une commande à régler passerait pour une commande sans reste à payer.
 */
const PAYMENT: Readonly<Record<PaymentStatus, Labelled>> = {
  // « Au compte » d'abord : c'est le régime (rien ne s'encaisse au checkout),
  // puis ce qui reste à faire (Hugo, 2026-10-20).
  not_required: { label: 'Au compte — à facturer', variant: 'neutral' },
  pending: { label: 'Paiement en attente', variant: 'warning' },
  paid: { label: 'Payée', variant: 'success' },
  failed: { label: 'Paiement échoué', variant: 'alert' },
  refunded: { label: 'Remboursée', variant: 'neutral' },
};

/**
 * Ce qu'il faut savoir d'une commande pour dire où elle en est. Le mode et
 * l'auteur d'une annulation sont facultatifs : un écran qui ne les sert pas
 * lit le mot générique de la table.
 */
export interface OrderProgress {
  readonly status: OrderStatus;
  readonly fulfillmentMethod?: FulfillmentMethod | undefined;
  readonly cancelledBy?: 'staff' | 'customer' | null | undefined;
}

const CANCELLED_BY: Readonly<Record<'staff' | 'customer', string>> = {
  staff: 'Annulée par l’équipe',
  customer: 'Annulée par le client',
};

const PICKED_UP_LABEL = 'Retirée';

/**
 * Le mot de l'avancement, résolu en un seul endroit. Une commande close se
 * dit selon son mode : « Livrée » partie chez le client, « Retirée » quand il
 * est venu la chercher. Une annulation nomme son auteur quand on le connaît ;
 * une annulation automatique reste « Annulée ».
 */
export function orderStatusLabel(order: OrderProgress): string {
  if (order.status === 'fulfilled' && order.fulfillmentMethod === 'pickup') {
    return PICKED_UP_LABEL;
  }
  if (order.status === 'cancelled' && order.cancelledBy != null) {
    return CANCELLED_BY[order.cancelledBy];
  }
  return STATUS[order.status].label;
}

export function orderStatusVariant(status: OrderStatus): FoldBadgeVariant {
  return STATUS[status].variant;
}

export function paymentStatusLabel(status: PaymentStatus): string {
  return PAYMENT[status].label;
}

export function paymentStatusVariant(status: PaymentStatus): FoldBadgeVariant {
  return PAYMENT[status].variant;
}

/**
 * Une commande à régler à la caisse de la boutique est `not_required` chez
 * nous, comme une commande au compte — mais elle n'est pas « au compte » :
 * le régime calculé au serveur le dit, et le libellé le suit. Jamais
 * « payée » : notre système ne le sait pas.
 */
const SHOP_TILL: Labelled = { label: 'À régler en boutique', variant: 'neutral' };

/**
 * Une commande offerte par l'équipe est `not_required`, mais elle n'est ni
 * « au compte » ni « réglée » : rien n'est dû, rien ne sera facturé.
 */
const OFFERED: Labelled = { label: 'Offerte', variant: 'neutral' };

/** Une commande interne d'un de nos restaurants : ni facturée, ni réglée. */
const IN_HOUSE: Labelled = { label: 'Commande interne — sans facturation', variant: 'neutral' };

/** Ce qu'on lit d'une commande pour dire son règlement. */
export interface SettlementShown {
  readonly paymentStatus: PaymentStatus;
  readonly settlement: SettlementRegime;
}

/** Déjà réglée à la caisse de la boutique : rien à encaisser au retrait. */
const SHOP_TILL_PREPAID: Labelled = { label: 'Prépayé en boutique', variant: 'neutral' };

/** Réglée par une application tierce — son nom viendra avec la commande qui le porte. */
const THIRD_PARTY_APP: Labelled = { label: 'Prépayé — application tierce', variant: 'neutral' };

/** Facturée par l'organisateur d'un événement : ne dit rien du paiement. */
const BILLED_OUTSIDE: Labelled = { label: 'Facturée hors de l’application', variant: 'neutral' };

/** Un régime servi par une API plus récente que cet écran : un mot neutre, jamais vide. */
const UNKNOWN_OFFLINE: Labelled = { label: 'Réglée hors ligne', variant: 'neutral' };

function settlementShownOf(order: SettlementShown): Labelled {
  switch (order.settlement) {
    case 'offered':
      return OFFERED;
    case 'in_house':
      return IN_HOUSE;
    case 'shop_till':
      return SHOP_TILL;
    case 'shop_till_prepaid':
      return SHOP_TILL_PREPAID;
    case 'third_party_app':
      return THIRD_PARTY_APP;
    case 'billed_outside':
      return BILLED_OUTSIDE;
    case 'paid':
    case 'due':
    case 'account':
    case 'free':
      return PAYMENT[order.paymentStatus];
    default:
      return UNKNOWN_OFFLINE;
  }
}

/** Le libellé du règlement d'une commande : son état, ou « À régler en boutique ». */
export function settlementStatusLabel(order: SettlementShown): string {
  return settlementShownOf(order).label;
}

export function settlementStatusVariant(order: SettlementShown): FoldBadgeVariant {
  return settlementShownOf(order).variant;
}

/**
 * « Retrait · <point> » / « Livraison par coursier ». Il y a plusieurs points
 * de retrait : le libellé nomme celui choisi (le nom de son adresse figée), et
 * dit « Retrait » seul quand le point n'a pas de nom ou qu'on ne le connaît
 * pas — la règle du bon et du mail de commande (`methodLabel` de l'API).
 */
export function fulfillmentLabel(method: FulfillmentMethod, pickupLabel?: string | null): string {
  if (method === 'delivery') {
    return 'Livraison par coursier';
  }
  const site = pickupLabel?.trim() ?? '';
  return site === '' ? 'Retrait' : `Retrait · ${site}`;
}

/**
 * Des centimes → « 6,33 € ». **Toujours les centimes**, jamais d'arrondi à
 * l'euro : c'est un montant facturé, pas un ordre de grandeur, et un client qui
 * compare à son relevé ne doit pas tomber sur un écart d'un centime.
 */
export function formatCents(cents: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

/**
 * Un **prix unitaire** en millicentimes (10⁻⁵ €) → « 8,18182 € ».
 *
 * Distinct de {@link formatCents}, et le rester est le point : un prix unitaire
 * et un montant ne s'écrivent pas pareil parce qu'ils ne sont pas la même
 * chose. Le premier peut porter jusqu'à cinq décimales — un hors taxe déduit
 * d'un prix d'étiquette, un devis grand compte posé au volume — le second
 * s'arrête au centime, parce qu'il est encaissé.
 *
 * Les décimales au-delà du centime ne s'affichent **que si elles existent** :
 * « 2,10 € » reste « 2,10 € », il n'y a rien à annoncer. Les afficher toujours
 * ferait passer chaque prix rond pour un prix calculé.
 */
export function formatMillicents(millicents: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 5,
  }).format(millicents / 100_000);
}

/** Un taux de TVA `0.055` → « 5,5 % ». */
export function formatVatRate(rate: number): string {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(rate * 100)} %`;
}

/**
 * Le même taux, mais donné en **pourcentage** : `5.5` → « 5,5 % ».
 *
 * Deux fonctions pour une seule mise en forme, parce que les deux unités
 * existent vraiment dans les données. Le facteur 100 vit ici, une fois, nommé —
 * laissé au site d'appel, il finit un jour du mauvais côté de la division.
 *
 * 🔴 **Ce paragraphe disait qu'une ligne de commande fige `vatRate` en fraction.
 * C'est faux**, et ça a coûté un « 550 % » sur l'écran d'une commande au
 * back-office : la colonne est un `Decimal(5,2)` documenté « %, ex. 5.50 ». Une
 * justification fausse est pire qu'une absence de justification — on s'en sert
 * pour choisir, et ici elle envoyait vers `formatVatRate`.
 *
 * Qui prend quoi, vérifié dans le schéma plutôt que supposé :
 *
 * - `OrderLineView.vatRate` — **pourcentage** (`5.5`) ⇒ `formatVatPercent` ;
 * - `LateFeeAdjustment.vatRatePercent` — pourcentage ⇒ `formatVatPercent` ;
 * - un taux en **fraction** (`0.055`) ⇒ `formatVatRate`. Le panier du client en
 *   manipule, d'où la fonction ; une commande passée, non.
 */
export function formatVatPercent(percent: number): string {
  return formatVatRate(percent / 100);
}

/**
 * Ce qu'une surtaxe de retard **dit d'elle-même** : « 15 % · TVA 20 % ».
 *
 * Sans signe : la ligne majore, sa place dans le récapitulatif le dit déjà, et
 * un « + » de plus à côté d'un montant positif se lit comme une correction.
 *
 * Le taux est donné **avec**, ici et nulle part ailleurs. Les marchandises
 * portent le leur ligne à ligne ; la surtaxe est la seule ligne dont on ne
 * pourrait pas le retrouver — le réglage qui l'a fixé aura changé.
 */
export function formatLateFeeTerms(frozen: LateFeeAdjustment): string {
  return `${formatAdjustmentValue(frozen.adjustment)} · TVA ${formatVatPercent(frozen.vatRatePercent)}`;
}

/**
 * Un ajustement → sa **forme**, telle qu'elle a été convenue : « −20 % » pour un
 * taux, « −15,00 € » pour un montant fixe. Rendre le taux plutôt que de le
 * recalculer depuis le montant est ce qui distingue une remise nommée d'un
 * chiffre orphelin — et une division ferait dire « −19,99 % » au premier arrondi.
 *
 * Le **signe est ici**, pas dans la mise en forme : sur un fil de commande, un
 * ajustement est toujours une remise. Ailleurs (un frais de zone) il majore, et
 * c'est {@link formatAdjustmentValue} qu'on appelle.
 */
export function formatAdjustment(adjustment: CartAdjustment): string {
  return `−${formatAdjustmentValue(adjustment)}`;
}

/** ISO (instant ou `YYYY-MM-DD`) → « 6 août 2026 ». */
export function formatOrderDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * ISO → « 6 août ». Sans l'année, pour la frise : elle couvre des jours, jamais
 * des années, et répéter « 2026 » à chaque jalon vole la place à l'heure.
 */
export function formatOrderDay(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/**
 * ISO → « 6 août, 14:32 ». L'**heure** est ce qui distingue une commande passée
 * juste avant l'heure limite d'une commande passée juste après — c'est-à-dire
 * celle qui entre dans le plan du soir de celle qu'il faudra arbitrer. Sur une
 * frise de production, c'est la précision utile.
 */
export function formatOrderInstant(iso: string): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const time = at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
}

/**
 * **Une commande interne ne montre aucun prix** (décidé par Hugo le
 * 2026-11-27) : ni prix unitaire, ni montant de ligne, ni remise, frais, TVA
 * ou total — les quantités seules, et {@link IN_HOUSE_ORDER_MENTION}. Ses
 * montants restent sur la commande ; ils ne s'affichent pas. La même règle
 * que le bon de livraison et la feuille de commande côté API.
 */
export function isPricedOrder(order: { readonly settlement: SettlementRegime }): boolean {
  return order.settlement !== 'in_house';
}

/** Ce que dit, à la place des montants, une commande interne. */
export const IN_HOUSE_ORDER_MENTION = 'Commande interne — sans facturation.';

/** Le mot qui tient la place du montant d'une commande interne dans une liste. */
export const IN_HOUSE_AMOUNT_WORD = 'Interne';

/**
 * Le montant d'en-tête d'une commande et son assiette. Un pro au compte n'y lit
 * que le HT — celui que le serveur a calculé (`pretaxCents`) —, comme dans son
 * récapitulatif : la TVA et le TTC sont sur la facture du mois.
 */
export function orderHeaderTotal(
  order: Pick<CustomerOrderView, 'settlement' | 'pretaxCents' | 'totalCents'>,
): { readonly cents: number; readonly basis: 'HT' | 'TTC' } {
  return order.settlement === 'account'
    ? { cents: order.pretaxCents, basis: 'HT' }
    : { cents: order.totalCents, basis: 'TTC' };
}
