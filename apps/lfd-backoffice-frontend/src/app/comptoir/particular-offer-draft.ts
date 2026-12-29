import { signal } from '@angular/core';
import {
  exactWindowOf,
  type AddressWindowMode,
  type FulfillmentMethod,
  type FulfillmentWindow,
  type OrderLineInput,
  type OrderOfferNature,
  type WindowMode,
} from '@lfd/contracts';
import type {
  AdminOrderEstimateNotice,
  CounterParticularOrderEstimatePayload,
  OfferedParticularOrderEstimatePayload,
} from '@lfd/backoffice-contracts';

import { offerOf } from '../commandes/nouvelle-commande/draft-payload';
import { offerReasonIssues } from '../commandes/nouvelle-commande/panier-blockers';
import {
  particularBlockersOf,
  particularEstimatePayloadOf,
  type ParticularOrderChoice,
} from './particular-order-draft';

/**
 * **Offrir la commande d'un particulier** (`la-commande-offerte.md`, § 2.10)
 * — ce que la saisie du particulier ajoute quand l'équipe choisit
 * « Offrir cette commande » : le motif, et le mode d'acheminement, puisqu'une
 * offerte peut être livrée à une adresse dictée.
 *
 * La commande part par sa route à elle (`/admin/offered-orders/particular`) :
 * aucun montant n'est calculé ici, le serveur rend la valeur offerte.
 */

const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/u;

/**
 * Pourquoi l'équipe ne peut pas livrer un particulier, en clair — `null` quand
 * elle le peut. Le réglage « Équipe, pour un particulier » en décide, comme au
 * serveur (`CartAdjustments.deliveryRoute`). Non lu (`null`), il ne propose pas
 * la livraison, et se dit tel : jamais « fermée », qu'on n'en sait rien.
 */
export function particularDeliveryClosedReasonOf(open: boolean | null): string | null {
  if (open === null) {
    return 'Le réglage de la livraison n’a pas pu être lu : seul le retrait est proposé. Rechargez la page pour réessayer.';
  }
  return open
    ? null
    : 'La livraison d’un particulier n’est pas ouverte à l’équipe (Réglages › Commandes › Qui commande).';
}

/** L'adresse dictée : rue, code postal, ville — le pays est la France. */
export interface DictatedAddress {
  readonly ligne1: string;
  readonly codePostal: string;
  readonly ville: string;
}

/** La tranche de livraison tapée ; vide tant qu'elle ne l'est pas. */
export interface TypedWindow {
  readonly start: string;
  readonly end: string;
  /** Échéance, créneau ou heure fixe, choisi à la saisie ; absent : le réglage. */
  readonly mode?: AddressWindowMode;
}

export const EMPTY_ADDRESS: DictatedAddress = { ligne1: '', codePostal: '', ville: '' };
export const EMPTY_WINDOW: TypedWindow = { start: '', end: '' };

/** Le pays d'une adresse dictée : la livraison ne sort pas de France. */
const DELIVERY_COUNTRY = 'France';

/** L'état de l'offre en cours de saisie, lu par le panier et par la page. */
export class ParticularOfferDraft {
  readonly offering = signal(false);
  readonly method = signal<FulfillmentMethod>('pickup');
  readonly address = signal<DictatedAddress>(EMPTY_ADDRESS);
  readonly deliveryWindow = signal<TypedWindow>(EMPTY_WINDOW);
  /** Le mode du réglage : une tranche, ou une heure limite seule. Le client suivant le garde. */
  readonly windowMode = signal<WindowMode>('slot');
  readonly nature = signal<OrderOfferNature | null>(null);
  readonly note = signal('');
  readonly notifyCustomer = signal(false);
  /** « Offrir la livraison » d'une commande déjà réglée (Hugo, 2026-12-29). */
  readonly offerDelivery = signal(false);

  /** Le client suivant : rien de l'offre précédente ne reste. */
  clear(): void {
    this.offering.set(false);
    this.method.set('pickup');
    this.address.set(EMPTY_ADDRESS);
    this.deliveryWindow.set(EMPTY_WINDOW);
    this.nature.set(null);
    this.note.set('');
    this.notifyCustomer.set(false);
    this.offerDelivery.set(false);
  }
}

/** Ce que l'offre a décidé, figé — la forme que lisent les fonctions pures. */
export interface ParticularOfferChoice {
  readonly method: FulfillmentMethod;
  readonly address: DictatedAddress;
  readonly deliveryWindow: TypedWindow;
  /** Absent : une tranche. */
  readonly windowMode?: WindowMode;
  readonly nature: OrderOfferNature | null;
  readonly note: string;
  readonly notifyCustomer: boolean;
}

export function offerChoiceOf(draft: ParticularOfferDraft): ParticularOfferChoice {
  return {
    method: draft.method(),
    address: draft.address(),
    deliveryWindow: draft.deliveryWindow(),
    windowMode: draft.windowMode(),
    nature: draft.nature(),
    note: draft.note(),
    notifyCustomer: draft.notifyCustomer(),
  };
}

function isAddressComplete(address: DictatedAddress): boolean {
  return (
    address.ligne1.trim() !== '' && address.codePostal.trim() !== '' && address.ville.trim() !== ''
  );
}

function isWindowComplete({
  deliveryWindow: window,
  windowMode,
}: Pick<ParticularDeliveryChoice, 'deliveryWindow' | 'windowMode'>): boolean {
  if ((window.mode ?? windowMode ?? 'slot') !== 'slot') {
    return TIME_HHMM.test(window.end);
  }
  return TIME_HHMM.test(window.start) && TIME_HHMM.test(window.end) && window.start < window.end;
}

/**
 * Le corps de l'estimation de la commande offerte, ou `null` tant qu'elle
 * n'est pas composable. Le motif n'y part que complet : incomplet, le serveur
 * chiffre la valeur pleine, et la validation reste retenue.
 */
export function offeredParticularEstimatePayloadOf(
  choice: ParticularOrderChoice,
  offer: ParticularOfferChoice,
  lines: readonly OrderLineInput[],
): OfferedParticularOrderEstimatePayload | null {
  const reason = offerOf('offered', offer.nature, offer.note, offer.notifyCustomer);
  const withReason = reason === null ? {} : { offer: reason };
  if (offer.method === 'pickup') {
    const pickup = particularEstimatePayloadOf(choice, lines);
    return pickup === null ? null : { ...pickup, ...withReason };
  }
  const delivered = deliveredPayloadOf(choice, offer, lines);
  return delivered === null ? null : { ...delivered, ...withReason };
}

/** Une livraison dictée au comptoir : l'adresse et la tranche. */
export type ParticularDeliveryChoice = Pick<
  ParticularOfferChoice,
  'address' | 'deliveryWindow' | 'windowMode'
>;

/** Le corps d'une commande livrée à l'adresse dictée, ou `null` tant qu'elle est incomplète. */
function deliveredPayloadOf(
  choice: ParticularOrderChoice,
  delivery: ParticularDeliveryChoice,
  lines: readonly OrderLineInput[],
): CounterParticularOrderEstimatePayload | null {
  if (
    lines.length === 0 ||
    choice.requestedDate === '' ||
    !isAddressComplete(delivery.address) ||
    !isWindowComplete(delivery)
  ) {
    return null;
  }
  return {
    buyerUserId: choice.buyerUserId,
    fulfillmentMethod: 'delivery',
    deliveryAddress: {
      label: '',
      ligne1: delivery.address.ligne1.trim(),
      ligne2: '',
      codePostal: delivery.address.codePostal.trim(),
      ville: delivery.address.ville.trim(),
      pays: DELIVERY_COUNTRY,
    },
    deliveryAddressId: null,
    pickupAddressId: null,
    requestedDeliveryDate: choice.requestedDate,
    requestedWindow: requestedWindowOf(delivery),
    note: choice.note,
    lines: [...lines],
  };
}

/** L'heure convenue, dans la forme qui dit son mode. */
function requestedWindowOf({
  deliveryWindow: { start, end, mode },
  windowMode,
}: ParticularDeliveryChoice): FulfillmentWindow {
  switch (mode ?? windowMode ?? 'slot') {
    case 'exact':
      return exactWindowOf(end);
    case 'deadline':
      return { start: null, end };
    case 'slot':
      return { start, end };
  }
}

/** Ce qui manque à l'heure, selon la façon dont elle se convient. */
const MISSING_TIME: Readonly<Record<AddressWindowMode, string>> = {
  exact: 'Heure fixe de livraison à saisir.',
  deadline: 'Heure limite de livraison à saisir.',
  slot: 'Créneau de livraison à saisir : de quelle heure à quelle heure.',
};

/** Une commande déjà réglée, à livrer : son adresse, et si sa livraison est offerte. */
export interface SettledDeliveryChoice extends ParticularDeliveryChoice {
  readonly offerDelivery: boolean;
}

/** Ce qui empêche de livrer une commande déjà réglée, refus du devis compris. */
export function settledDeliveryBlockersOf(input: {
  readonly delivery: ParticularDeliveryChoice;
  readonly empty: boolean;
  readonly requestedDate: string;
  readonly refusal: AdminOrderEstimateNotice | null;
}): readonly string[] {
  return [
    ...deliveryBlockersOf(input.delivery, input.empty, input.requestedDate),
    ...(input.refusal === null ? [] : [input.refusal.message]),
  ];
}

/** Ce qui empêche d'offrir, dit en clair : l'acheminement, puis le motif, puis le refus. */
export function offeredParticularBlockersOf(input: {
  readonly offer: ParticularOfferChoice;
  readonly empty: boolean;
  readonly pickupAddressId: string | null;
  readonly hasSlots: boolean;
  readonly window: ParticularOrderChoice['window'];
  readonly requestedDate: string;
  readonly refusal: AdminOrderEstimateNotice | null;
}): readonly string[] {
  const { offer, refusal, ...rest } = input;
  const route =
    offer.method === 'pickup'
      ? particularBlockersOf({ ...rest, refusal: null })
      : deliveryBlockersOf(offer, rest.empty, rest.requestedDate);
  return [
    ...route,
    ...offerReasonIssues(offer.nature, offer.note),
    ...(refusal === null ? [] : [refusal.message]),
  ];
}

function deliveryBlockersOf(
  offer: ParticularDeliveryChoice,
  empty: boolean,
  requestedDate: string,
): readonly string[] {
  const blockers: string[] = [];
  if (empty) {
    blockers.push('Le panier est vide.');
  }
  if (!isAddressComplete(offer.address)) {
    blockers.push('Adresse de livraison à compléter : rue, code postal et ville.');
  }
  if (!isWindowComplete(offer)) {
    blockers.push(MISSING_TIME[offer.deliveryWindow.mode ?? offer.windowMode ?? 'slot']);
  }
  if (requestedDate === '') {
    blockers.push('Jour de livraison à choisir.');
  }
  return blockers;
}

/**
 * Ce que la saisie demande au devis : la commande notée au comptoir, ou la
 * commande offerte — chacune par sa route.
 */
export type ParticularEstimateBody =
  | { readonly offered: false; readonly payload: CounterParticularOrderEstimatePayload }
  | { readonly offered: true; readonly payload: OfferedParticularOrderEstimatePayload };

/** Le corps du devis : offert quand l'offre est cochée (`offer` non nul), sinon celui du comptoir. */
export function particularEstimateBodyOf(
  choice: ParticularOrderChoice,
  offer: ParticularOfferChoice | null,
  lines: readonly OrderLineInput[],
  // Une commande déjà réglée, à livrer ; `null` : elle se retire.
  delivery: SettledDeliveryChoice | null = null,
): ParticularEstimateBody | null {
  if (offer !== null) {
    const payload = offeredParticularEstimatePayloadOf(choice, offer, lines);
    return payload === null ? null : { offered: true, payload };
  }
  if (delivery !== null) {
    const delivered = deliveredPayloadOf(choice, delivery, lines);
    return delivered === null
      ? null
      : {
          offered: false,
          payload: delivery.offerDelivery ? { ...delivered, offerDelivery: true } : delivered,
        };
  }
  const payload = particularEstimatePayloadOf(choice, lines);
  return payload === null ? null : { offered: false, payload };
}
