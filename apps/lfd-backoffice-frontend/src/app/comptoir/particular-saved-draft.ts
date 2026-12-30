import {
  exactWindowOf,
  isExactWindow,
  type CatalogItemView,
  type FulfillmentWindow,
  type PickupAddressView,
  type WindowMode,
} from '@lfd/contracts';
import type { ParticularOrderDraftPayload } from '@lfd/backoffice-contracts';

import type { CartStore } from '../commandes/nouvelle-commande/cart.store';
import { restoreLines } from '../commandes/nouvelle-commande/draft-payload';
import {
  type DraftStore,
  EMPTY_ADDRESS,
  tomorrowIso,
} from '../commandes/nouvelle-commande/draft.store';
import { mayDeliverParticular, type ParticularOfferDraft } from './particular-offer-draft';
import type { ParticularSettlementDraft } from './particular-settlement-draft';

/** Tout ce que la saisie d'un particulier tient à l'écran, hors la personne. */
export interface ParticularEntry {
  readonly cart: CartStore;
  /** L'acheminement, le jour, la note, et le dépassement d'une limite. */
  readonly route: DraftStore;
  readonly offer: ParticularOfferDraft;
  readonly settlement: ParticularSettlementDraft;
}

type SavedWindow = ParticularOrderDraftPayload['deliveryWindow'];

const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/u;
const NO_WINDOW: SavedWindow = { start: '', end: '' };

/** L'heure de livraison telle que le brouillon la garde, son mode dit. */
function savedWindowOf(window: FulfillmentWindow | null): SavedWindow {
  if (window === null) {
    return NO_WINDOW;
  }
  if (window.start === null) {
    return { start: '', end: window.end, mode: 'deadline' };
  }
  return { start: window.start, end: window.end, mode: isExactWindow(window) ? 'exact' : 'slot' };
}

/** L'heure gardée, si elle est complète ; à moitié tapée, elle se retape. */
function windowOf(saved: SavedWindow, setting: WindowMode): FulfillmentWindow | null {
  const { start, end } = saved;
  if (!TIME_HHMM.test(end)) {
    return null;
  }
  switch (saved.mode ?? setting) {
    case 'exact':
      return exactWindowOf(end);
    case 'deadline':
      return { start: null, end };
    case 'slot':
      return TIME_HHMM.test(start) && start < end ? { start, end } : null;
  }
}

/** La saisie telle qu'elle est, même incomplète : ce que le brouillon garde. */
export function particularDraftPayloadOf(
  entry: ParticularEntry,
  estimatedTotalCents: number | null,
): ParticularOrderDraftPayload {
  const { route, offer, settlement } = entry;
  const mode = settlement.mode();
  const delivered = route.method() === 'delivery';
  return {
    fulfillmentMethod: route.method(),
    pickupAddressId: route.pickupId() === '' ? null : route.pickupId(),
    requestedDeliveryDate: route.requestedDate() === '' ? null : route.requestedDate(),
    // L'heure va dans le champ de son mode : c'est là qu'un écran d'avant la relit.
    // Un créneau seulement proposé ne se garde pas : repris, il passerait pour convenu.
    requestedWindow: delivered || route.windowProposed() ? null : route.window(),
    address: { ...route.address() },
    deliveryWindow: savedWindowOf(delivered ? route.window() : null),
    offerDelivery: offer.offerDelivery(),
    note: route.note(),
    settlement: {
      // « Facturée hors de l'application » vient d'un bon, qui n'a pas de brouillon.
      mode: mode === 'billed_outside' ? 'shop_till' : mode,
      appChoice: settlement.appChoice(),
      otherName: settlement.otherName(),
      reference: settlement.reference(),
    },
    offering: offer.offering(),
    offerNature: offer.nature(),
    offerNote: offer.note(),
    offerNotifiesCustomer: offer.notifyCustomer(),
    itemLimitOverrideReason: route.itemLimitOverriding() ? route.itemLimitReason() : '',
    estimatedTotalCents,
    lines: [...entry.cart.toPayloadLines()],
  };
}

/**
 * Repose un brouillon à l'écran, aux prix du rayon d'aujourd'hui, et rend les
 * articles qui ne s'y vendent plus. Un point fermé depuis laisse celui déjà
 * proposé, son créneau à rechoisir. À payer au retrait, il rouvre au retrait :
 * un brouillon peut garder une livraison choisie avant de changer de règlement.
 */
export function restoreParticularEntry(
  entry: ParticularEntry,
  saved: ParticularOrderDraftPayload,
  shelf: {
    readonly catalogue: readonly CatalogItemView[];
    readonly pickups: readonly PickupAddressView[];
    /** Le réglage, pour une heure gardée sans son mode. */
    readonly windowMode: WindowMode;
  },
): readonly string[] {
  const { lines, dropped } = restoreLines(saved, shelf.catalogue);
  const pickupOpen = shelf.pickups.some((point) => point.id === saved.pickupAddressId);
  const { route, offer, settlement } = entry;
  const method = mayDeliverParticular(saved.offering, saved.settlement.mode)
    ? saved.fulfillmentMethod
    : 'pickup';
  entry.cart.restore(lines);
  route.restore({
    ...route.snapshot(),
    method,
    pickupId: pickupOpen ? (saved.pickupAddressId ?? '') : route.pickupId(),
    // Une API d'avant ne rend pas le complément : il vaut alors vide.
    address: { ...EMPTY_ADDRESS, ...saved.address },
    window:
      method === 'delivery'
        ? windowOf(saved.deliveryWindow, shelf.windowMode)
        : pickupOpen
          ? saved.requestedWindow
          : null,
    requestedDate: saved.requestedDeliveryDate ?? tomorrowIso(),
    note: saved.note,
    itemLimitReason: saved.itemLimitOverrideReason,
  });

  offer.offerDelivery.set(saved.offerDelivery);
  offer.offering.set(saved.offering);
  offer.nature.set(saved.offerNature);
  offer.note.set(saved.offerNote);
  offer.notifyCustomer.set(saved.offerNotifiesCustomer);

  settlement.mode.set(saved.settlement.mode);
  settlement.appChoice.set(saved.settlement.appChoice);
  settlement.listedAppName.set(null);
  settlement.otherName.set(saved.settlement.otherName);
  settlement.reference.set(saved.settlement.reference);
  return dropped;
}
