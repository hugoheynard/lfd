import type {
  AdminOrderListView,
  AdminOrderSort,
  AdminOrdersQuery,
  FulfillmentMethod,
  OrderClientele,
  OrderStatus,
  PaymentStatus,
} from '@lfd/contracts';
import type { FoldSelectOption } from 'fold-ng';
import { orderStatusLabel, paymentStatusLabel } from '@lfd/b2b-ui/order';

import { CLIENTELE_LABELS, METHOD_LABELS } from '../shared/order-identity/order-identity';

/**
 * **Les filtres de la liste des commandes, tels que l'URL les porte.**
 *
 * L'URL est la source : un filtre posé se partage en copiant l'adresse, et le
 * retour depuis le détail le retrouve (page-commandes.md, §3). Les noms des
 * paramètres sont ceux de `GET /admin/orders`, pour qu'aucune traduction ne
 * sépare ce qu'on lit dans la barre d'adresse de ce que le serveur reçoit.
 *
 * Rien ici n'importe de schéma zod : la boucle des valeurs admises est tenue
 * par des `Record` exhaustifs, que le compilateur complète quand un état naît.
 */
export interface OrderListFilters {
  /**
   * `abandoned_attempts` : les seules tentatives de règlement par carte
   * abandonnées ; `to_review` : les commandes à vérifier (plan du visa des
   * commandes) ; `null` : les commandes. Un onglet, pas un filtre — « Retirer
   * les filtres » le garde.
   */
  readonly view: Exclude<AdminOrderListView, 'orders'> | null;
  readonly clientele: OrderClientele | null;
  readonly method: FulfillmentMethod | null;
  readonly status: OrderStatus | null;
  readonly paymentStatus: PaymentStatus | null;
  readonly placedFrom: string | null;
  readonly placedTo: string | null;
  readonly fulfillmentFrom: string | null;
  readonly fulfillmentTo: string | null;
  readonly q: string | null;
  /**
   * `shown` : les commandes annulées aussi ; `null` (le défaut) : masquées —
   * la case « Masquer les annulées », cochée d'office (Hugo, 2026-11-21).
   */
  readonly cancelled: typeof CANCELLED_SHOWN | null;
  /**
   * L'ordre de la liste ; `null` : le défaut, la plus récente en tête. Un
   * réglage d'affichage, pas un filtre — « Retirer les filtres » le garde.
   */
  readonly sort: AdminOrderSort | null;
}

/** La valeur d'adresse qui montre les annulées ; son absence les masque. */
export const CANCELLED_SHOWN = 'shown';

export type OrderListFilterKey = keyof OrderListFilters;

/** La valeur « Tous » d'un filtre à choix — jamais envoyée au serveur. */
export const ANY = 'any';
export type Choice<T extends string> = T | typeof ANY;

export const NO_FILTERS: OrderListFilters = {
  view: null,
  clientele: null,
  method: null,
  status: null,
  paymentStatus: null,
  placedFrom: null,
  placedTo: null,
  fulfillmentFrom: null,
  fulfillmentTo: null,
  q: null,
  cancelled: null,
  sort: null,
};

/** Les ordres que l'adresse peut nommer — le défaut est l'absence de `sort`. */
const SORTS: Readonly<Record<Exclude<AdminOrderSort, 'placed_desc'>, true>> = {
  placed_asc: true,
  fulfillment_desc: true,
  fulfillment_asc: true,
  customer_asc: true,
  customer_desc: true,
};

/** Exhaustif : un état ajouté au contrat ne compile pas tant qu'il manque ici. */
const STATUSES: Readonly<Record<OrderStatus, true>> = {
  draft: true,
  placed: true,
  confirmed: true,
  in_production: true,
  ready: true,
  partially_handed_over: true,
  fulfilled: true,
  cancelled: true,
  no_show: true,
};

const PAYMENT_STATUSES: Readonly<Record<PaymentStatus, true>> = {
  not_required: true,
  pending: true,
  paid: true,
  failed: true,
  refunded: true,
};

/** Les deux listes, et l'onglet qui les nomme. */
export type OrderListTab = AdminOrderListView;

/** Les onglets que l'adresse peut nommer — « Commandes » est l'absence d'onglet. */
const VIEWS: Readonly<Record<Exclude<AdminOrderListView, 'orders'>, true>> = {
  abandoned_attempts: true,
  to_review: true,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function keysOf<T extends string>(record: Readonly<Record<T, unknown>>): T[] {
  return Object.keys(record) as T[];
}

function oneOf<T extends string>(record: Readonly<Record<T, unknown>>, raw: unknown): T | null {
  return typeof raw === 'string' && Object.hasOwn(record, raw) ? (raw as T) : null;
}

function dayOf(raw: unknown): string | null {
  return typeof raw === 'string' && DAY.test(raw) ? raw : null;
}

function textOf(raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw.trim() : '';
  return text === '' ? null : text;
}

// Les mots de la clientèle et du mode sont partagés avec la Supervision (2026-11-01).
export { clienteleLabel, methodLabel } from '../shared/order-identity/order-identity';

/**
 * Les paramètres d'URL → des filtres. Une valeur inconnue (une adresse tapée à
 * la main, un état retiré depuis) tombe à « Tous » au lieu de partir au serveur,
 * qui la refuserait d'un 400 et viderait l'écran.
 */
export function filtersFromParams(params: Readonly<Record<string, unknown>>): OrderListFilters {
  return {
    view: oneOf(VIEWS, params['view']),
    clientele: oneOf(CLIENTELE_LABELS, params['clientele']),
    method: oneOf(METHOD_LABELS, params['method']),
    status: oneOf(STATUSES, params['status']),
    paymentStatus: oneOf(PAYMENT_STATUSES, params['paymentStatus']),
    placedFrom: dayOf(params['placedFrom']),
    placedTo: dayOf(params['placedTo']),
    fulfillmentFrom: dayOf(params['fulfillmentFrom']),
    fulfillmentTo: dayOf(params['fulfillmentTo']),
    q: textOf(params['q']),
    cancelled: params['cancelled'] === CANCELLED_SHOWN ? CANCELLED_SHOWN : null,
    sort: oneOf(SORTS, params['sort']),
  };
}

/**
 * Des filtres → les paramètres d'URL. Un filtre vide **disparaît** de
 * l'adresse (`null` le retire au `navigate`) : une URL sans filtre reste
 * `/commandes`, et non une traîne de `?status=&method=`.
 */
export function filtersToParams(filters: OrderListFilters): Record<string, string | null> {
  return { ...filters };
}

/** Des filtres → la requête du serveur, sans les vides. */
export function filtersToQuery(filters: OrderListFilters): Partial<AdminOrdersQuery> {
  const query: { -readonly [K in keyof AdminOrdersQuery]?: AdminOrdersQuery[K] } = {};
  if (filters.view !== null) query.view = filters.view;
  if (filters.clientele !== null) query.clientele = filters.clientele;
  if (filters.method !== null) query.method = filters.method;
  if (filters.status !== null) query.status = filters.status;
  if (filters.paymentStatus !== null) query.paymentStatus = filters.paymentStatus;
  if (filters.placedFrom !== null) query.placedFrom = filters.placedFrom;
  if (filters.placedTo !== null) query.placedTo = filters.placedTo;
  if (filters.fulfillmentFrom !== null) query.fulfillmentFrom = filters.fulfillmentFrom;
  if (filters.fulfillmentTo !== null) query.fulfillmentTo = filters.fulfillmentTo;
  if (filters.q !== null) query.q = filters.q;
  if (filters.sort !== null) query.sort = filters.sort;
  // Les tentatives abandonnées sont toutes annulées : leur vue n'a pas la case.
  if (filters.cancelled === null && filters.view !== 'abandoned_attempts') {
    query.hideCancelled = true;
  }
  return query;
}

/**
 * Vrai quand au moins un filtre est posé — le vide se dit alors autrement.
 * L'onglet n'en est pas un.
 */
export function hasFilters(filters: OrderListFilters): boolean {
  return Object.entries(filters).some(
    ([key, value]) => key !== 'view' && key !== 'sort' && value !== null,
  );
}

function withAny<T extends string>(
  anyLabel: string,
  values: readonly T[],
  label: (value: T) => string,
): FoldSelectOption<Choice<T>>[] {
  return [
    { value: ANY, label: anyLabel },
    ...values.map((value) => ({ value, label: label(value) })),
  ];
}

export const CLIENTELE_CHOICES = withAny(
  'Tous',
  keysOf(CLIENTELE_LABELS),
  (v) => CLIENTELE_LABELS[v],
);
export const METHOD_CHOICES = withAny('Tous', keysOf(METHOD_LABELS), (v) => METHOD_LABELS[v]);
export const STATUS_CHOICES = withAny('Tous', keysOf(STATUSES), (status) =>
  orderStatusLabel({ status }),
);
export const PAYMENT_CHOICES = withAny('Tous', keysOf(PAYMENT_STATUSES), paymentStatusLabel);
