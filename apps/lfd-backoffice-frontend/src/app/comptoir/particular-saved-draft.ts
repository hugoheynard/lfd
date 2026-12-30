import type { WritableSignal } from '@angular/core';
import type { CatalogItemView, FulfillmentWindow, PickupAddressView } from '@lfd/contracts';
import type { ParticularOrderDraftPayload } from '@lfd/backoffice-contracts';

import type { CartStore } from '../commandes/nouvelle-commande/cart.store';
import { restoreLines } from '../commandes/nouvelle-commande/draft-payload';
import { tomorrowIso } from '../commandes/nouvelle-commande/draft.store';
import type { ParticularOfferDraft } from './particular-offer-draft';
import type { ParticularSettlementDraft } from './particular-settlement-draft';

/** Tout ce que la saisie d'un particulier tient à l'écran, hors la personne. */
export interface ParticularEntry {
  readonly cart: CartStore;
  readonly route: ParticularOfferDraft;
  readonly settlement: ParticularSettlementDraft;
  readonly pickupId: WritableSignal<string | null>;
  readonly requestedDate: WritableSignal<string>;
  readonly window: WritableSignal<FulfillmentWindow | null>;
  readonly note: WritableSignal<string>;
  readonly limitOverriding: WritableSignal<boolean>;
  readonly limitReason: WritableSignal<string>;
}

/** La saisie telle qu'elle est, même incomplète : ce que le brouillon garde. */
export function particularDraftPayloadOf(
  entry: ParticularEntry,
  estimatedTotalCents: number | null,
): ParticularOrderDraftPayload {
  const { route, settlement } = entry;
  const mode = settlement.mode();
  return {
    fulfillmentMethod: route.method(),
    pickupAddressId: entry.pickupId(),
    requestedDeliveryDate: entry.requestedDate() === '' ? null : entry.requestedDate(),
    requestedWindow: entry.window(),
    address: { ...route.address() },
    deliveryWindow: { ...route.deliveryWindow() },
    offerDelivery: route.offerDelivery(),
    note: entry.note(),
    settlement: {
      // « Facturée hors de l'application » vient d'un bon, qui n'a pas de brouillon.
      mode: mode === 'billed_outside' ? 'shop_till' : mode,
      appChoice: settlement.appChoice(),
      otherName: settlement.otherName(),
      reference: settlement.reference(),
    },
    offering: route.offering(),
    offerNature: route.nature(),
    offerNote: route.note(),
    offerNotifiesCustomer: route.notifyCustomer(),
    itemLimitOverrideReason: entry.limitOverriding() ? entry.limitReason() : '',
    estimatedTotalCents,
    lines: [...entry.cart.toPayloadLines()],
  };
}

/**
 * Repose un brouillon à l'écran, aux prix du rayon d'aujourd'hui, et rend les
 * articles qui ne s'y vendent plus. Un point fermé depuis laisse celui déjà
 * proposé, son créneau à rechoisir.
 */
export function restoreParticularEntry(
  entry: ParticularEntry,
  saved: ParticularOrderDraftPayload,
  shelf: {
    readonly catalogue: readonly CatalogItemView[];
    readonly pickups: readonly PickupAddressView[];
  },
): readonly string[] {
  const { lines, dropped } = restoreLines(saved, shelf.catalogue);
  const pickupOpen = shelf.pickups.some((point) => point.id === saved.pickupAddressId);
  entry.cart.restore(lines);
  if (pickupOpen) {
    entry.pickupId.set(saved.pickupAddressId);
  }
  entry.window.set(pickupOpen ? saved.requestedWindow : null);
  entry.requestedDate.set(saved.requestedDeliveryDate ?? tomorrowIso());
  entry.note.set(saved.note);
  entry.limitOverriding.set(saved.itemLimitOverrideReason !== '');
  entry.limitReason.set(saved.itemLimitOverrideReason);

  const { mode, ...deliveryWindow } = saved.deliveryWindow;
  entry.route.method.set(saved.fulfillmentMethod);
  entry.route.address.set(saved.address);
  entry.route.deliveryWindow.set(mode === undefined ? deliveryWindow : { ...deliveryWindow, mode });
  entry.route.offerDelivery.set(saved.offerDelivery);
  entry.route.offering.set(saved.offering);
  entry.route.nature.set(saved.offerNature);
  entry.route.note.set(saved.offerNote);
  entry.route.notifyCustomer.set(saved.offerNotifiesCustomer);

  entry.settlement.mode.set(saved.settlement.mode);
  entry.settlement.appChoice.set(saved.settlement.appChoice);
  entry.settlement.listedAppName.set(null);
  entry.settlement.otherName.set(saved.settlement.otherName);
  entry.settlement.reference.set(saved.settlement.reference);
  return dropped;
}
