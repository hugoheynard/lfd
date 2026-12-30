import type { CatalogItemView, DeliveryContact } from '@lfd/contracts';
import type {
  CustomerShelfPricesView,
  EventContactView,
  EventSupplyDraftView,
  EventSupplyLeftOutView,
  EventSupplyLineView,
} from '@lfd/backoffice-contracts';
import { saleQuantityLabel, toCatalogProduct } from '@lfd/b2b-ui/catalog';
import type { TotalRow } from '@lfd/b2b-ui/order';

import { saleLineOf, type CartLine } from '../commandes/nouvelle-commande/cart.store';
import type { DraftAddress } from '../commandes/nouvelle-commande/draft.store';

/**
 * **Du bon de l'atelier à la saisie d'une commande particulier**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 5) : ce que l'écran
 * reprend, et ce qu'il laisse à l'équipe. Aucun montant n'est calculé ici.
 */

/** Ce qui préremplit la recherche de la personne, puis la création de sa fiche. */
export interface ParticularPrefill {
  /** Essayés l'un après l'autre, tant que rien ne répond. */
  readonly searches: readonly string[];
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phone: string;
}

/** Les articles à mettre au panier, et ce qui se transmet au fournil à la main. */
export interface SupplyCart {
  readonly lines: readonly CartLine[];
  readonly leftOut: readonly EventSupplyLeftOutView[];
}

/**
 * Les articles du bon, **à la quantité du bon** : ni minimum ni pas ne la
 * corrigent en silence, le devis refuse et dit pourquoi. Deux lignes du même
 * produit n'en font qu'une. Un article que ce rayon ne montre pas rejoint les
 * lignes laissées de côté plutôt que de disparaître.
 */
export function supplyCartOf(
  draft: Pick<EventSupplyDraftView, 'lines' | 'leftOut'>,
  shelf: readonly CatalogItemView[],
  prices: CustomerShelfPricesView,
): SupplyCart {
  const items = new Map(shelf.map((item) => [item.sku, item] as const));
  const priced = new Map(prices.items.map((item) => [item.sku, item] as const));
  const lines = new Map<string, CartLine>();
  const leftOut = [...draft.leftOut];
  for (const line of draft.lines) {
    const item = items.get(line.sku);
    if (item === undefined || (item.saleUnit ?? 'piece') !== line.saleUnit) {
      leftOut.push({
        label: line.label,
        quantity: supplyQuantityLabel(line),
        note: line.note,
        reason: 'off_shelf',
      });
      continue;
    }
    const known = lines.get(line.sku);
    lines.set(line.sku, {
      sku: line.sku,
      name: item.name,
      unitPriceMillicents: priced.get(line.sku)?.unitPriceMillicents ?? item.unitPriceMillicents,
      // L'équipe n'est pas tenue au minimum d'une pièce ; au poids, le pas reste.
      ...(line.saleUnit === 'weight' ? saleLineOf(toCatalogProduct(item)) : {}),
      quantity: (known?.quantity ?? 0) + line.quantity,
    });
  }
  return { lines: [...lines.values()], leftOut };
}

/** « 42 pièces », « 3,5 kg ». */
export function supplyQuantityLabel({
  quantity,
  saleUnit,
}: Pick<EventSupplyLineView, 'quantity' | 'saleUnit'>): string {
  const label = saleQuantityLabel(quantity, saleUnit);
  return saleUnit === 'weight' ? label : `${label} pièce${quantity > 1 ? 's' : ''}`;
}

/** Pourquoi une ligne ne part pas avec la commande. */
export function leftOutReasonLabel(reason: EventSupplyLeftOutView['reason']): string {
  return reason === 'free'
    ? 'libellé libre, sans produit du catalogue'
    : 'absent du rayon des particuliers';
}

/** « Mini pizzas, 42 pièces (14 de chaque) ». */
export function leftOutLabel({ label, quantity, note }: EventSupplyLeftOutView): string {
  return `${label}, ${quantity}${note === null ? '' : ` (${note})`}`;
}

/** L'adresse de l'événement ; son complément reste sur la ligne de la rue, lisible partout. */
export function supplyAddressOf(draft: EventSupplyDraftView): DraftAddress | null {
  if (draft.fulfillment.method === 'pickup' || draft.fulfillment.address === null) {
    return null;
  }
  const { ligne1, ligne2, codePostal, ville } = draft.fulfillment.address;
  return {
    ligne1: [ligne1, ligne2].filter((part) => part.trim() !== '').join(', '),
    ligne2: '',
    codePostal,
    ville,
  };
}

/** Un nom écrit d'un bloc : le premier mot, puis le reste. L'équipe le corrige à l'écran. */
export function splitName(name: string): { readonly firstName: string; readonly lastName: string } {
  const [firstName = '', ...rest] = name.trim().split(/\s+/u);
  return { firstName, lastName: rest.join(' ') };
}

/**
 * La recherche compare un mot à un champ à la fois : le nom entier ne trouverait
 * personne. Le téléphone d'abord, puis le nom de famille.
 */
export function prefillOf(contact: EventContactView | null): ParticularPrefill | null {
  if (contact === null) {
    return null;
  }
  const { firstName, lastName } = splitName(contact.name);
  const phone = contact.phone?.trim() ?? '';
  return {
    searches: [phone, lastName === '' ? firstName : lastName].filter((term) => term !== ''),
    firstName,
    lastName,
    email: contact.email?.trim() ?? '',
    phone,
  };
}

export const NO_CONTACT: DeliveryContact = { prenom: '', nom: '', telephone: '' };

/** Le contact sur place proposé ; sans téléphone il ne sert à personne, et reste vide. */
export function onSiteContactOf(contact: EventContactView | null): DeliveryContact {
  const telephone = contact?.phone?.trim() ?? '';
  if (contact === null || telephone === '') {
    return NO_CONTACT;
  }
  const { firstName, lastName } = splitName(contact.name);
  return { prenom: firstName, nom: lastName, telephone };
}

/** `none` : aucun contact, c'est permis. `partial` : le serveur le refuserait. */
export function contactStateOf(contact: DeliveryContact): 'none' | 'partial' | 'complete' {
  const filled = [contact.prenom, contact.nom, contact.telephone].filter(
    (value) => value.trim() !== '',
  ).length;
  return filled === 0 ? 'none' : filled === 3 ? 'complete' : 'partial';
}

const DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' });

/** « 17 h 30 ». */
export function supplyTimeLabel({ time }: Pick<EventSupplyDraftView, 'time'>): string {
  return time.replace(':', ' h ');
}

/** « Retrait à Labo, jeudi 31 décembre 2026 à 17 h 30 ». */
export function supplyPlanLabel(draft: EventSupplyDraftView): string {
  const { fulfillment } = draft;
  const where =
    fulfillment.method === 'pickup'
      ? `Retrait à ${fulfillment.pickupName}`
      : `Livraison${fulfillment.address === null ? '' : ` à ${fulfillment.address.ville}`}`;
  return `${where}, ${DAY.format(new Date(`${draft.day}T00:00:00Z`))} à ${supplyTimeLabel(draft)}`;
}

/** Les deux paramètres d'adresse qui ouvrent la saisie depuis un bon ; un seul ne suffit pas. */
export function opensFromBon(eventId: string | undefined, bonId: string | undefined): boolean {
  return !!eventId && !!bonId;
}

/** Où revenir quand l'adresse ne le dit pas : les commandes de l'événement. */
export function supplyHomeOf(eventId: string | undefined): string {
  return `/evenements/${encodeURIComponent(eventId ?? '')}?onglet=commandes`;
}

/** Une adresse interne, dans les deux morceaux qu'un lien de retour demande. */
export function backLinkOf(target: string): {
  readonly path: string;
  readonly queryParams: Record<string, string>;
} {
  const [path = '', query = ''] = target.split('?');
  return { path, queryParams: Object.fromEntries(new URLSearchParams(query)) };
}

/** Le total d'une commande facturée hors de l'application : une valeur interne, jamais un dû. */
export const INTERNAL_VALUE_LABEL = 'Valeur au tarif de la boutique, non réclamée';

export function asInternalValue(rows: readonly TotalRow[]): readonly TotalRow[] {
  return rows.map((row) => (row.key === 'total' ? { ...row, label: INTERNAL_VALUE_LABEL } : row));
}
