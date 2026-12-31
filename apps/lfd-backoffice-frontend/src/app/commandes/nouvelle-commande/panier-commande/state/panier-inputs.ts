import type { Signal } from '@angular/core';
import type {
  BudgetCommitmentRequirementsView,
  DeliveryZoneView,
  CustomerAudience,
  DeliveryAddressView,
  DeliveryAvailabilityView,
  PickupAddressView,
} from '@lfd/contracts';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';

import type { CartStore } from '../../cart.store';
import type { DraftStore } from '../../draft.store';
import type { OrderEntryBuyer } from '../../order-entry-customer';

/**
 * Ce que la page donne au panier d'un pro, tel que ses parties le lisent.
 * `PanierCommande` le porte et le documente ; chaque partie n'en demande que le sien
 * (`Pick`).
 */
export interface PanierInputs {
  readonly cart: Signal<CartStore>;
  readonly draft: Signal<DraftStore>;
  readonly companyName: Signal<string>;
  readonly buyers: Signal<readonly OrderEntryBuyer[]>;
  readonly pickups: Signal<readonly PickupAddressView[]>;
  readonly addresses: Signal<readonly DeliveryAddressView[]>;
  readonly zones: Signal<readonly DeliveryZoneView[]>;
  readonly deliveryAvailability: Signal<DeliveryAvailabilityView>;
  readonly audience: Signal<CustomerAudience>;
  readonly preferredPickupId: Signal<string | null>;
  readonly canKeepAddress: Signal<boolean>;
  readonly counterPlaceId: Signal<string | null>;
  readonly shelfSourceLabel: Signal<string | null>;
  readonly shelfIssue: Signal<string | null>;
  readonly settlesOnAccount: Signal<boolean>;
  readonly linkOffered: Signal<boolean>;
  readonly payerIsPublic: Signal<boolean>;
  readonly payerIsInHouse: Signal<boolean>;
  readonly commitmentRequirements: Signal<BudgetCommitmentRequirementsView | null>;
  readonly commitmentRequirementsFailed: Signal<boolean>;
  readonly externalOrderNumberAccepted: Signal<boolean>;
  readonly estimate: Signal<AdminOrderEstimateView | null>;
}
