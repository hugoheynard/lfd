import type { DeliveryAddressView, FulfillmentWindow, PublicPickupSlot } from '@lfd/contracts';

import { distinctWindows } from './planner-grid';

/** L'heure `HH:mm` d'un instant, à Paris. */
const PARIS_TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Europe/Paris',
});

/*
 * **Les créneaux d'un lieu**, ceux que le dialogue d'une rangée propose (plan
 * `planificateur/plan-planificateur-de-commandes.md`, § 6.1) — lus là où la
 * boutique les lit déjà : le carnet pour une adresse, les créneaux publiés
 * pour un point. Rien n'est inventé : un lieu sans créneau n'en propose aucun.
 */

/** Les créneaux du carnet d'une adresse, tous jours confondus. */
export function bookWindows(address: DeliveryAddressView): readonly FulfillmentWindow[] {
  const list = address.specs.slotList;
  const slots =
    list.mode === 'everyday' ? list.slots : Object.values(list.byDay).flatMap((day) => day ?? []);
  return distinctWindows(slots.map((slot) => ({ start: slot.start, end: slot.end })));
}

/** Les créneaux publiés d'un point, en heures de Paris. */
export function pickupWindows(slots: readonly PublicPickupSlot[]): readonly FulfillmentWindow[] {
  return distinctWindows(
    slots.map((slot) => ({
      start: PARIS_TIME.format(new Date(slot.startAt)),
      end: PARIS_TIME.format(new Date(slot.endAt)),
    })),
  );
}
