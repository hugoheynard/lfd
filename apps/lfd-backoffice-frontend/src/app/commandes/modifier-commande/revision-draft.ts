import type {
  BillingAddressPayload,
  CatalogItemView,
  DeliveryAddressView,
  OfferedOptionGroupView,
  OrderLineInput,
  OrderRevisionQuotePayload,
  OrderView,
  PickupAddressView,
} from '@lfd/contracts';

import { optionChoicesField } from '@lfd/b2b-ui/line-options';
import { paidLinesOf } from '@lfd/b2b-ui/order';

import type { FulfillmentChoice } from '../nouvelle-commande/acheminement-commande/acheminement-commande';
import { requestedLineOf, type CartLine } from '../nouvelle-commande/cart.store';
import { saleTermsOf } from '../nouvelle-commande/draft-payload';
import { NEW_ADDRESS, type DraftSnapshot } from '../nouvelle-commande/draft.store';

/**
 * **La commande passée, remise dans la forme de la saisie** — et le chemin
 * retour (voir `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »).
 *
 * La modification réutilise le panier et le brouillon de la saisie par
 * l'équipe : ces deux fonctions pures sont toute la traduction, comme
 * `draft-payload.ts` l'est pour un brouillon mis de côté.
 */

/** Deux adresses sont la même si la rue et le code postal concordent. */
function sameStreet(
  left: Pick<BillingAddressPayload, 'ligne1' | 'codePostal'>,
  right: Pick<BillingAddressPayload, 'ligne1' | 'codePostal'>,
): boolean {
  return (
    left.ligne1.trim() === right.ligne1.trim() && left.codePostal.trim() === right.codePostal.trim()
  );
}

/**
 * Les lignes PAYÉES de la commande, **à leur prix figé** : c'est celui qu'une ligne
 * déjà présente garde (R3). Les lignes ajoutées prendront le prix du jour, que
 * seul le devis dit.
 *
 * La ligne offerte n'entre pas au panier : renvoyée, elle serait un achat. Le serveur
 * recalcule le cadeau (`documentation/promotions/plan-une-seule-bouteille.md`, U4).
 *
 * L'unité est celle FIGÉE sur la ligne (P5) ; le pas et le minimum d'un
 * article au poids viennent du catalogue du jour — sans lui, le stepper
 * avance au gramme et le serveur juge.
 *
 * Les options choisies (« dont 2 tranchés ») reviennent avec la ligne.
 */
export function revisionCartOf(
  order: {
    readonly lines: readonly Pick<
      OrderView['lines'][number],
      | 'sku'
      | 'productName'
      | 'unitPriceMillicents'
      | 'quantity'
      | 'saleUnit'
      | 'gift'
      | 'optionChoices'
    >[];
  },
  catalogue: readonly CatalogItemView[] = [],
): readonly CartLine[] {
  const bySku = new Map(catalogue.map((item) => [item.sku, item] as const));
  return paidLinesOf(order.lines).map((line) => {
    const item = bySku.get(line.sku);
    const base = {
      sku: line.sku,
      name: line.productName,
      unitPriceMillicents: line.unitPriceMillicents,
      quantity: line.quantity,
      ...optionChoicesField(line.optionChoices),
    };
    if (line.saleUnit !== 'weight') {
      // Le minimum de pièces d'AUJOURD'HUI (plan quantité minimale, révision) :
      // il borne ce qu'on change, pas ce qu'on garde tel quel.
      return { ...base, ...(item === undefined ? {} : saleTermsOf(item)) };
    }
    return { ...base, ...(item === undefined ? {} : saleTermsOf(item)), saleUnit: 'weight' };
  });
}

/**
 * Les groupes d'options à proposer par SKU en révision : ceux que le catalogue
 * propose au client, **et les choix que la commande porte déjà**, sous leurs
 * libellés figés. Le serveur garde admis un choix déjà figé que le catalogue ne
 * propose plus ; sans lui à l'écran, on ne pourrait ni le voir ni le retirer —
 * y compris quand la table du client est illisible, ou sans société.
 */
export function revisionOptionGroupsOf(
  offered: ReadonlyMap<string, readonly OfferedOptionGroupView[]>,
  order: { readonly lines: readonly Pick<OrderView['lines'][number], 'sku' | 'optionChoices'>[] },
): ReadonlyMap<string, readonly OfferedOptionGroupView[]> {
  const bySku = new Map(offered);
  for (const line of order.lines) {
    for (const kept of line.optionChoices ?? []) {
      bySku.set(line.sku, withKeptChoice(bySku.get(line.sku) ?? [], kept));
    }
  }
  return bySku;
}

function withKeptChoice(
  groups: readonly OfferedOptionGroupView[],
  kept: NonNullable<OrderView['lines'][number]['optionChoices']>[number],
): readonly OfferedOptionGroupView[] {
  const choice = { key: kept.choice, label: kept.choiceLabel };
  if (!groups.some((group) => group.id === kept.group)) {
    return [...groups, { id: kept.group, name: kept.groupName, choices: [choice] }];
  }
  return groups.map((group) =>
    group.id !== kept.group || group.choices.some((known) => known.key === kept.choice)
      ? group
      : { ...group, choices: [...group.choices, choice] },
  );
}

/**
 * La ligne telle que la révision l'envoie. Le serveur lit une absence
 * d'`optionChoices` comme « garder celles de la ligne » : une ligne qui en
 * portait les redit donc toujours, liste vide comprise — sinon retirer la
 * dernière option ne changerait rien.
 */
function revisedLineOf(line: CartLine, hadOptions: boolean): OrderLineInput {
  const requested = requestedLineOf(line);
  return hadOptions && requested.optionChoices === undefined
    ? { ...requested, optionChoices: [] }
    : requested;
}

/**
 * Le plancher du stepper d'une ligne en révision : le minimum de l'article, ou
 * la quantité D'ORIGINE de la ligne quand elle était déjà dessous — une ligne
 * gardée telle quelle passe (Hugo, 2026-10-29). Le plancher se lit sur la
 * commande et non sur le panier : montée au minimum par erreur, la ligne peut
 * revenir à sa quantité d'origine (correctif demandé par Hugo le même jour).
 *
 * `original` = la quantité de la ligne dans la commande, `null` pour une ligne
 * ajoutée pendant la révision.
 */
export function revisionFloorOf(line: Pick<CartLine, 'minimum'>, original: number | null): number {
  const minimum = line.minimum ?? 1;
  return original !== null && original < minimum ? original : minimum;
}

/**
 * La quantité qu'on pose quand le champ d'une ligne en révision demande
 * `requested` : le serveur refuse une ligne CHANGÉE sous le minimum, et laisse
 * passer une ligne revenue à sa quantité d'origine.
 *
 * - zéro ou moins retire la ligne ;
 * - au minimum ou au-dessus, ou à la quantité d'origine, la demande passe ;
 * - sous le minimum, une baisse revient à la quantité d'origine quand elle
 *   était dessous, et une hausse va jusqu'au minimum.
 */
export function revisedQuantityOf(
  line: Pick<CartLine, 'quantity' | 'minimum'>,
  original: number | null,
  requested: number,
): number {
  const minimum = line.minimum ?? 1;
  if (requested <= 0 || requested >= minimum || requested === original) {
    return requested;
  }
  const belowFromTheStart = original !== null && original < minimum;
  return belowFromTheStart && requested < line.quantity ? original : minimum;
}

/**
 * Les décisions de la commande, dans la forme du brouillon.
 *
 * Le point de retrait est celui que la commande porte (`pickupAddressId`, le
 * site figé à la passation) — plus aucun rapprochement par l'adresse. Une
 * commande d'avant le site figé, ou un point que ce client ne se voit plus
 * offrir, laisse le choix vide : l'écran présélectionne alors comme à la
 * saisie, et le devis dira « Point de retrait » parmi les changements — rien
 * ne bascule en silence. L'adresse livrée, elle, se rapproche encore du
 * carnet par sa rue.
 */
export function revisionDraftOf(
  order: Pick<
    OrderView,
    | 'fulfillmentMethod'
    | 'pickupAddressId'
    | 'deliveryAddress'
    | 'fulfillment'
    | 'requestedDeliveryDate'
    | 'note'
  >,
  pickups: readonly Pick<PickupAddressView, 'id'>[],
  addresses: readonly Pick<DeliveryAddressView, 'id' | 'ligne1' | 'codePostal'>[],
): DraftSnapshot {
  const point = pickups.find((p) => p.id === order.pickupAddressId);
  const delivered = order.deliveryAddress;
  const known =
    delivered === null ? undefined : addresses.find((entry) => sameStreet(entry, delivered));
  return {
    buyerUserId: null,
    method: order.fulfillmentMethod,
    pickupId: point?.id ?? '',
    addressId: delivered === null ? '' : (known?.id ?? NEW_ADDRESS),
    address: {
      ligne1: delivered?.ligne1 ?? '',
      ligne2: delivered?.ligne2 ?? '',
      codePostal: delivered?.codePostal ?? '',
      ville: delivered?.ville ?? '',
    },
    keepAddress: false,
    window: order.fulfillment.window.value,
    requestedDate: order.requestedDeliveryDate ?? '',
    note: order.note,
    // Sans objet : le payeur et le règlement ne changent pas (R2).
    settlement: 'link',
    offerNature: null,
    offerNote: '',
    offerNotifiesCustomer: false,
    offerDelivery: false,
    itemLimitReason: '',
  };
}

/** Ce que la saisie a arrêté, hors des articles. */
export interface RevisionDecisions {
  readonly fulfillment: FulfillmentChoice;
  /** L'entrée du carnet retenue en livraison, `null` pour une adresse dictée. */
  readonly bookAddressId: string | null;
  readonly requestedDeliveryDate: string;
  readonly note: string;
}

/**
 * La commande **voulue**, entière, telle que le devis et la modification la
 * reçoivent.
 *
 * Le contact et l'exigence de signature ne se saisissent pas ici : ils sont
 * renvoyés tels que la commande les porte quand ils y ont été CHOISIS
 * (`override`), et omis sinon — l'absence fait relire le réglage, comme à la
 * passation. Les renvoyer toujours transformerait un défaut en choix.
 */
export function revisionContentOf(
  order: Pick<OrderView, 'fulfillment'> & {
    readonly lines: readonly Pick<OrderView['lines'][number], 'sku' | 'optionChoices'>[];
  },
  decisions: RevisionDecisions,
  lines: readonly CartLine[],
): OrderRevisionQuotePayload {
  const { fulfillment } = decisions;
  const delivered = fulfillment.method === 'delivery';
  const { contact, signatureRequired } = order.fulfillment;
  const optioned = new Set(
    order.lines.filter((line) => (line.optionChoices ?? []).length > 0).map((line) => line.sku),
  );
  return {
    fulfillmentMethod: fulfillment.method,
    deliveryAddress: delivered ? fulfillment.deliveryAddress : null,
    deliveryAddressId: delivered ? decisions.bookAddressId : null,
    pickupAddressId: delivered ? null : fulfillment.pickupAddressId,
    requestedDeliveryDate: decisions.requestedDeliveryDate,
    // Clé OMISE sans tranche, jamais `null` : cf. la saisie (`onPlace`).
    ...(fulfillment.window === null ? {} : { requestedWindow: fulfillment.window }),
    ...(contact.source === 'override' ? { deliveryContact: contact.value } : {}),
    ...(signatureRequired.source === 'override'
      ? { signatureRequired: signatureRequired.value }
      : {}),
    note: decisions.note,
    lines: lines.map((line) => revisedLineOf(line, optioned.has(line.sku))),
  };
}

/**
 * L'entrée du carnet effectivement retenue — la même résolution que le
 * sélecteur d'acheminement (`''` = la première du carnet).
 */
export function bookAddressIdOf(
  addressId: string,
  addresses: readonly Pick<DeliveryAddressView, 'id'>[],
): string | null {
  const effective = addressId === '' ? (addresses[0]?.id ?? NEW_ADDRESS) : addressId;
  return effective === NEW_ADDRESS ? null : effective;
}
