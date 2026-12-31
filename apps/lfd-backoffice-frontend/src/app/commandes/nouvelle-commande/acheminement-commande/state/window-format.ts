import type { FulfillmentWindow, PickupSlot } from '@lfd/contracts';
import { fulfillmentWindowLabel } from '../../../../shared/window-label';

const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/u;

/** L'heure tapée est-elle complète, `HH:mm` ? */
export function isTime(value: string): boolean {
  return TIME_HHMM.test(value);
}

/** `07:00-08:00`, ou `-08:00` sans borne basse — la clé d'un `PickupSlot`. */
export function windowId(window: FulfillmentWindow): string {
  return `${window.start ?? ''}-${window.end}`;
}

/** Un créneau du point dans une liste, et s'il est réservé aux pros. */
export function pickupSlotOption(slot: PickupSlot): { value: string; label: string } {
  const reserved = slot.access === 'pro' ? ' · réservé aux pros' : '';
  return { value: slot.id, label: `${fulfillmentWindowLabel(slot)}${reserved}` };
}
