import type { CatalogItemView, CustomerSkuStat, OrderView } from '@lfd/contracts';
import {
  firstSaleQuantityOf,
  pieceMultipleOf,
  saleQuantityLabel,
  saleStepOf,
  settleSaleQuantity,
  toCatalogProduct,
  type CatalogProduct,
} from '@lfd/b2b-ui/catalog';
import { formatCents, formatMillicents, type OrderRowView } from '@lfd/b2b-ui/order';

import {
  ABSENT_LABEL,
  lockedLabelOf,
  shelfPricingOf,
  type ShelfPriceIndex,
  type ShelfPricing,
} from '../customer-shelf-prices';
import { shelfHintOf } from '../immediate-pickup';

/** Une commande passée, telle que la liste la montre — pro ou particulier. */
export type PastOrderRow = OrderRowView;

/** Une ligne à reprendre d'une commande passée. */
export type PastOrderLine = Pick<
  OrderView['lines'][number],
  'sku' | 'productName' | 'quantity' | 'saleUnit' | 'unitPriceMillicents' | 'gift'
>;

/** Une commande passée qu'on relit, pour en reprendre les lignes. */
export interface PastOrder {
  readonly orderNumber: string;
  readonly placedAt: string;
  readonly lines: readonly PastOrderLine[];
}

/**
 * Une ligne proposée : le produit tel que la rangée partagée le rend, plus la
 * **raison** de sa présence — ce que cette source-là sait dire de lui.
 */
export interface ProposedLine {
  readonly product: CatalogProduct;
  /**
   * Prix unitaire HT en **millicentimes**. La rangée affiche `product.price`, déjà
   * formaté ; le panier, lui, a besoin du nombre pour sommer. Deux
   * représentations du même prix, et c'est assumé : formater dans le panier
   * puis reparser à l'addition serait pire.
   */
  readonly unitPriceMillicents: number;
  /** Une seconde ligne d'écran : « 12 commandes · 480 pcs », « ×24 ». */
  readonly hint: string;
  /** La quantité que la source suggère : 1 au catalogue, celle d'une commande. */
  readonly quantity: number;
  /** Faux = plus au catalogue, ou pas au rayon du client : montré, pas proposable à l'ajout. */
  readonly available: boolean;
  /** « HT » au prix d'un pro, « TTC » au prix d'un particulier. */
  readonly priceSuffix: string;
  /** Le prix barré du rayon du client, déjà formaté ; absent s'il n'y a rien à barrer. */
  readonly struckPrice?: string;
  /** Ce que dit la rangée d'un article qui ne s'ajoute pas. */
  readonly unavailableLabel: string;
}

const RETIRED_LABEL = 'Retiré du catalogue';

/**
 * Pose le sort d'un SKU au rayon du client sur une rangée : son prix (barré
 * s'il le faut), ou l'impossibilité de l'ajouter. Sans table, rien ne change.
 */
function withShelfPricing(line: ProposedLine, pricing: ShelfPricing | null): ProposedLine {
  if (pricing === null) {
    return line;
  }
  if (pricing.kind !== 'priced') {
    return {
      ...line,
      product: { ...line.product, outOfStock: true },
      available: false,
      unavailableLabel: pricing.kind === 'locked' ? pricing.label : ABSENT_LABEL,
    };
  }
  return {
    ...line,
    product: { ...line.product, price: pricing.price },
    unitPriceMillicents: pricing.unitPriceMillicents,
    priceSuffix: pricing.suffix,
    ...(pricing.struckFrom === null
      ? {}
      : { struckPrice: `${pricing.struckFrom} ${pricing.suffix}` }),
  };
}

/** Le rayon de ce client se lit-il en TTC, celui d'un particulier ? */
function readsTtc(pricing: ShelfPricing | null): boolean {
  return pricing?.kind === 'priced' && pricing.suffix === 'TTC';
}

/**
 * Une ligne passée garde son prix d'alors tant qu'elle se reprend ; ce que ce client ne
 * peut plus prendre n'en montre aucun : on ne le tiendrait pas.
 */
function withShelfAvailability(line: ProposedLine, pricing: ShelfPricing | null): ProposedLine {
  if (pricing === null || pricing.kind === 'priced') {
    return line;
  }
  const { price: _then, ...product } = line.product;
  return withShelfPricing({ ...line, product }, pricing);
}

export function fromCatalog(
  item: CatalogItemView,
  shelfLeft: ReadonlyMap<string, number> | null,
  prices: ShelfPriceIndex | null,
): ProposedLine {
  const product = toCatalogProduct(item);
  const left = shelfLeft?.get(item.sku);
  const line: ProposedLine = {
    product,
    unitPriceMillicents: item.unitPriceMillicents,
    hint:
      left === undefined
        ? item.sku
        : `${item.sku} · ${shelfHintOf(left, item.saleUnit ?? 'piece')}`,
    quantity: product.minimum ?? 1,
    available: product.outOfStock !== true,
    priceSuffix: 'HT',
    unavailableLabel: RETIRED_LABEL,
  };
  // Un article que le catalogue rend déjà indisponible le reste, quel que soit son prix.
  return product.outOfStock === true
    ? line
    : withShelfPricing(line, shelfPricingOf(prices, item.sku));
}

/**
 * Ce que la rangée doit savoir d'un article au poids — l'unité, le pas, le
 * minimum, « / kg » —, repris du catalogue (P5). Rien pour une pièce, ni pour
 * un SKU que le catalogue ne connaît plus.
 */
function saleTermsOf(item: CatalogItemView | undefined): Partial<CatalogProduct> {
  if (item === undefined) {
    return {};
  }
  const { saleUnit, step, minimum, unit, outOfStock, multiple } = toCatalogProduct(item);
  if (saleUnit !== 'weight') {
    // Une pièce n'apporte que son multiple de commande, que le serveur tient
    // pour l'équipe (`plan-multiple-de-commande.md`, Q5) ; pas son minimum :
    // l'équipe n'y est pas tenue (décidé par Hugo le 2026-11-23).
    return multiple === undefined ? {} : { multiple };
  }
  return {
    saleUnit,
    unit: unit ?? '/ kg',
    ...(step === undefined ? {} : { step }),
    ...(minimum === undefined ? {} : { minimum }),
    ...(outOfStock === undefined ? {} : { outOfStock }),
  };
}

/**
 * La quantité moyenne par commande, ramenée sur ce que l'article accepte :
 * une pièce au moins, ou au poids un multiple du pas qui atteint le minimum —
 * le serveur refuserait une moyenne de 437 g sur un pas de 100 g.
 */
function averageQuantityOf(stat: CustomerSkuStat, item: CatalogItemView | undefined): number {
  const average = stat.totalQuantity / Math.max(1, stat.orderCount);
  const step = item === undefined ? 1 : (saleStepOf(item) ?? 1);
  const first = item === undefined ? 1 : (firstSaleQuantityOf(item) ?? step);
  return Math.max(first, Math.round(average / step) * step);
}

export function fromHabit(
  stat: CustomerSkuStat,
  item: CatalogItemView | undefined,
  prices: ShelfPriceIndex | null,
): ProposedLine {
  const orders = stat.orderCount > 1 ? `${stat.orderCount} commandes` : '1 commande';
  const terms = saleTermsOf(item);
  const pricing = shelfPricingOf(prices, stat.sku);
  // Une ligne au poids se cumule en grammes : « 3,5 kg », pas « 3500 pcs ».
  const total =
    terms.saleUnit === 'weight'
      ? saleQuantityLabel(stat.totalQuantity, 'weight')
      : `${stat.totalQuantity} pcs`;
  const line: ProposedLine = {
    product: {
      id: stat.sku,
      name: stat.productName,
      // Un SKU retiré n'a plus de tarif : afficher le dernier facturé
      // annoncerait un prix qu'on ne tiendra pas. `outOfStock` fait rendre à la
      // rangée son état « indisponible » plutôt qu'un bouton d'ajout.
      ...(stat.stillAvailable ? { price: formatMillicents(stat.unitPriceMillicents) } : {}),
      outOfStock: !stat.stillAvailable,
      ...terms,
    },
    unitPriceMillicents: stat.unitPriceMillicents,
    // Le cumul est en HT : il ne se montre pas à côté d'un prix TTC.
    hint: readsTtc(pricing)
      ? `${orders} · ${total}`
      : `${orders} · ${total} · ${formatCents(stat.totalCents)}`,
    // La quantité MOYENNE par commande, arrondie : reprendre le cumul de l'année
    // remplirait le panier de 480 croissants.
    quantity: averageQuantityOf(stat, item),
    available: stat.stillAvailable,
    priceSuffix: 'HT',
    // Verrouillé (réservé ailleurs, hors carte) n'est pas « retiré » : le dire.
    unavailableLabel:
      stat.lockedReason === undefined ? RETIRED_LABEL : lockedLabelOf(stat.lockedReason),
  };
  return stat.stillAvailable ? withShelfPricing(line, pricing) : line;
}

/**
 * La quantité d'une commande reprise : la sienne ; au poids, relevée au
 * minimum d'aujourd'hui, que le serveur exige ; à la pièce, recalée sur le
 * multiple de commande du jour s'il y en a un (`plan-multiple-de-commande.md`).
 * Une pièce n'a pas de minimum pour l'équipe.
 */
function resumedQuantityOf(quantity: number, item: CatalogItemView | undefined): number {
  if (item === undefined) {
    return quantity;
  }
  if (item.saleUnit === 'weight') {
    return Math.max(quantity, firstSaleQuantityOf(item) ?? 0);
  }
  const multiple = pieceMultipleOf(item);
  return multiple === null ? quantity : settleSaleQuantity(quantity, undefined, multiple);
}

export function fromOrderLine(
  line: PastOrderLine,
  item: CatalogItemView | undefined,
  prices: ShelfPriceIndex | null,
): ProposedLine {
  const proposed: ProposedLine = {
    product: {
      id: line.sku,
      name: line.productName,
      price: formatMillicents(line.unitPriceMillicents),
      ...saleTermsOf(item),
      // L'unité figée sur la ligne fait foi, même si l'article a quitté le catalogue.
      ...(line.saleUnit === 'weight' ? { saleUnit: 'weight' as const, unit: '/ kg' } : {}),
    },
    unitPriceMillicents: line.unitPriceMillicents,
    hint: `×${saleQuantityLabel(line.quantity, line.saleUnit)}`,
    quantity: resumedQuantityOf(line.quantity, item),
    available: true,
    priceSuffix: 'HT',
    unavailableLabel: RETIRED_LABEL,
  };
  const pricing = shelfPricingOf(prices, line.sku);
  // Un particulier lit le TTC du jour : le HT d'une vieille commande ne lui dit rien.
  return readsTtc(pricing)
    ? withShelfPricing(proposed, pricing)
    : withShelfAvailability(proposed, pricing);
}
