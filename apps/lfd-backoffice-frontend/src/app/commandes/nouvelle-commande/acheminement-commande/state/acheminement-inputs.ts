import type { Signal } from '@angular/core';
import type {
  CustomerAudience,
  DeliveryAddressView,
  DeliveryAvailabilityView,
  DeliveryZoneView,
  PickupAddressView,
} from '@lfd/contracts';
import type { DraftStore } from '../../draft.store';

/**
 * Les réglages que la page donne à l'acheminement, tels que ses parties les lisent.
 * `AcheminementCommande` les porte tous et les documente ; chaque partie n'en
 * demande que les siens (`Pick`).
 */
export interface AcheminementInputs {
  readonly draft: Signal<DraftStore>;
  readonly audience: Signal<CustomerAudience>;
  readonly pickups: Signal<readonly PickupAddressView[]>;
  readonly preferredPickupId: Signal<string | null>;
  readonly explicitPickup: Signal<boolean>;
  readonly publicSlotsOnly: Signal<boolean>;
  readonly counterPlaceId: Signal<string | null>;
  readonly shelfOffered: Signal<boolean>;
  readonly shelfSourceLabel: Signal<string | null>;
  readonly addresses: Signal<readonly DeliveryAddressView[]>;
  readonly addressBook: Signal<boolean>;
  readonly canKeepAddress: Signal<boolean>;
  readonly complementAsked: Signal<boolean>;
  readonly zones: Signal<readonly DeliveryZoneView[]>;
  readonly zonesUnread: Signal<boolean>;
  readonly deliveryOffered: Signal<boolean>;
  readonly timingChoice: Signal<boolean>;
  readonly closedReason: Signal<string | null>;
  readonly deliveryAvailability: Signal<
    Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c' | 'openToB2cStaff' | 'windowMode'>
  >;
}
