import {
  EMPTY_POSTAL_DRAFT,
  postalDraftFrom,
  postalIssue,
  toBillingPayload,
  type PostalDraft,
} from '@lfd/b2b-ui/company';
import type {
  EventFulfillmentPayload,
  EventOrderPayload,
  EventOrderView,
} from '@lfd/backoffice-contracts';
import type { PickupAddressView } from '@lfd/contracts';

import type { EventCustomer } from './event-customers.service';

/** Le choix « Autre adresse » de la liste : jamais un identifiant du carnet. */
export const TYPED_ADDRESS = '__typed__';

/** Ce que le panneau garde en cours de saisie. */
export interface EventOrderDraft {
  readonly name: string;
  readonly day: string;
  /** `HH:MM`, ou `''` tant qu'elle n'est pas connue. */
  readonly time: string;
  readonly method: 'pickup' | 'delivery' | null;
  /** `''` tant qu'aucun point n'est choisi. */
  readonly pickupAddressId: string;
  /** Une entrée du carnet, {@link TYPED_ADDRESS}, ou `''`. */
  readonly addressId: string;
  readonly typedAddress: PostalDraft;
}

export type AddressBook = Pick<EventCustomer, 'addresses'>;

/** Un client sans compte n'a pas de carnet : son adresse se saisit. */
export const NO_ADDRESS_BOOK: AddressBook = { addresses: [] };

/** Ce que la saisie lit d'un point de retrait. */
export type PickupChoice = Pick<PickupAddressView, 'id' | 'label' | 'ville'>;

export function emptyOrderDraft(day: string): EventOrderDraft {
  return {
    name: '',
    day,
    time: '',
    method: null,
    pickupAddressId: '',
    addressId: '',
    typedAddress: EMPTY_POSTAL_DRAFT,
  };
}

/** Une commande enregistrée, remise en saisie ; une adresse du carnet y est reconnue, une adresse effacée est à redonner. */
export function draftFromOrder(order: EventOrderView, book: AddressBook): EventOrderDraft {
  const { fulfillment } = order;
  const base: EventOrderDraft = {
    ...emptyOrderDraft(order.day),
    name: order.name,
    time: order.time ?? '',
    method: fulfillment.method,
  };
  if (fulfillment.method === 'pickup') {
    return { ...base, pickupAddressId: fulfillment.pickupAddressId };
  }
  if (fulfillment.address === null) {
    return base;
  }
  const typedAddress = postalDraftFrom(fulfillment.address);
  const recorded = JSON.stringify(toBillingPayload(typedAddress));
  const known = book.addresses.find(
    (entry) => JSON.stringify(toBillingPayload(postalDraftFrom(entry))) === recorded,
  );
  return known === undefined
    ? { ...base, addressId: TYPED_ADDRESS, typedAddress }
    : { ...base, addressId: known.id };
}

/** Un point fermé depuis redevient à choisir ; un carnet vide ouvre directement la saisie. */
export function fitOrderDraft(
  draft: EventOrderDraft,
  book: AddressBook,
  pickups: readonly PickupChoice[],
): EventOrderDraft {
  return {
    ...draft,
    pickupAddressId: pickups.some((point) => point.id === draft.pickupAddressId)
      ? draft.pickupAddressId
      : '',
    addressId: book.addresses.length === 0 ? TYPED_ADDRESS : draft.addressId,
  };
}

/** Ce qui part au serveur, ou `null` tant que tout n'est pas rempli. */
export function orderPayloadOf(
  draft: EventOrderDraft,
  book: AddressBook,
): EventOrderPayload | null {
  const fulfillment = fulfillmentOf(draft, book);
  const name = draft.name.trim();
  return name === '' || draft.day === '' || fulfillment === null
    ? null
    : { name, day: draft.day, time: draft.time === '' ? null : draft.time, fulfillment };
}

/** Ce qu'il reste à remplir, nommé : un bouton éteint sans raison ne s'explique pas. */
export function missingInOrder(draft: EventOrderDraft, book: AddressBook): readonly string[] {
  const missing: string[] = [];
  if (draft.name.trim() === '') missing.push('le nom');
  if (draft.day === '') missing.push('le jour');
  if (draft.method === null) missing.push('l’acheminement');
  else if (fulfillmentOf(draft, book) === null) {
    missing.push(
      draft.method === 'pickup' ? 'le point de retrait' : 'l’adresse de livraison complète',
    );
  }
  return missing;
}

function fulfillmentOf(draft: EventOrderDraft, book: AddressBook): EventFulfillmentPayload | null {
  if (draft.method === null) {
    return null;
  }
  if (draft.method === 'pickup') {
    return draft.pickupAddressId === ''
      ? null
      : { method: 'pickup', pickupAddressId: draft.pickupAddressId };
  }
  const booked = book.addresses.find((entry) => entry.id === draft.addressId);
  if (booked === undefined && draft.addressId !== TYPED_ADDRESS) {
    return null;
  }
  const postal = booked === undefined ? draft.typedAddress : postalDraftFrom(booked);
  return postalIssue(postal) !== '' || postal.pays.trim() === ''
    ? null
    : { method: 'delivery', address: toBillingPayload(postal) };
}
