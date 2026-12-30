import { pickupOpenTo, pickupSlots, type PickupAddressView, type PickupSlot } from '@lfd/contracts';

/** Les points où un particulier peut retirer : ceux ouverts à sa clientèle. */
export function particularPickupsOf(
  points: readonly PickupAddressView[],
): readonly PickupAddressView[] {
  return points.filter((point) => pickupOpenTo(point, 'b2c'));
}

/** Le point par défaut : celui du comptoir qui saisit, s'il est ouvert au particulier. */
export function defaultPickupIdOf(
  points: readonly PickupAddressView[],
  counterPlaceId: string | null,
): string | null {
  return points.some((point) => point.id === counterPlaceId) ? counterPlaceId : null;
}

/** Les créneaux publics du point : un créneau « réservé aux pros » n'est pas le sien. */
export function particularSlotsOf(point: PickupAddressView | null): readonly PickupSlot[] {
  return point === null
    ? []
    : pickupSlots(point.opening).filter((slot) => slot.access === 'public');
}
