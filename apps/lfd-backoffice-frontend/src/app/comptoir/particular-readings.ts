import { computed, inject, signal } from '@angular/core';
import type {
  CatalogItemView,
  DeliveryAvailabilityView,
  DeliveryZoneView,
  PickupAddressView,
} from '@lfd/contracts';
import type {
  CounterParticularDeliveryView,
  CustomerShelfPricesView,
} from '@lfd/backoffice-contracts';

import { DeliveryZonesService } from '../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../b2b/reglages/pickup-addresses.service';
import { AdminCatalogService } from '../commandes/catalog.service';
import { CounterParticularsService } from './counter-particulars.service';
import type { SupplyShelf } from './particular-event-supply';
import { particularDeliveryClosedReasonOf } from './particular-offer-draft';
import { particularPickupsOf } from './particular-order-draft';
import { particularShelfOf } from './particular-shelf';

/**
 * **Ce que la saisie d'un particulier lit au serveur** : son rayon, ses prix, les points
 * ouverts, et ce que l'équipe peut lui livrer. Une instance par page, créée dans son
 * contexte d'injection.
 */
export class ParticularReadings {
  private readonly api = inject(CounterParticularsService);
  private readonly catalogService = inject(AdminCatalogService);
  private readonly pickupsService = inject(PickupAddressesService);
  private readonly zonesService = inject(DeliveryZonesService);

  /** La liste : le rayon du particulier seul, jamais le catalogue entier. */
  readonly catalogue = signal<readonly CatalogItemView[]>([]);
  /** Ses prix : TTC et promotions publiques, tels que son espace les montre. */
  readonly shelfPrices = signal<CustomerShelfPricesView | null>(null);
  readonly pickups = signal<readonly PickupAddressView[]>([]);
  /** Les zones servies aux particuliers ; `null` : pas lues, le serveur juge. */
  readonly zones = signal<readonly DeliveryZoneView[] | null>(null);
  /** L'équipe peut-elle livrer un particulier ; `null` tant que ce n'est pas lu. */
  readonly deliverySetting = signal<CounterParticularDeliveryView | null>(null);

  readonly deliveryClosedReason = computed(() =>
    particularDeliveryClosedReasonOf(this.deliverySetting()?.open ?? null),
  );

  /** Le même réglage, dans la forme que lit l'acheminement ; fermé tant qu'il n'est pas lu. */
  readonly deliveryAvailability = computed<
    Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c' | 'openToB2cStaff' | 'windowMode'>
  >(() => ({
    openToB2b: false,
    openToB2c: false,
    openToB2cStaff: this.deliverySetting()?.open ?? false,
    windowMode: this.deliverySetting()?.windowMode ?? 'slot',
  }));

  /**
   * Lit tout ce que la saisie demande, sans rien poser : la page le pose par `show`.
   *
   * @throws l'erreur du serveur si le rayon, ses prix ou les points manquent : l'écran ne
   * retombe jamais sur le catalogue entier et ses prix d'étiquette.
   */
  async read(): Promise<SupplyShelf> {
    const [catalogue, prices, points] = await Promise.all([
      this.catalogService.list(),
      this.api.shelfPrices(),
      this.pickupsService.list(),
      this.readDelivery(),
      this.readZones(),
    ]);
    return {
      catalogue: particularShelfOf(catalogue, prices),
      prices,
      pickups: particularPickupsOf(points),
    };
  }

  show(shelf: SupplyShelf): void {
    this.catalogue.set(shelf.catalogue);
    this.shelfPrices.set(shelf.prices);
    this.pickups.set(shelf.pickups);
  }

  /**
   * L'équipe peut-elle livrer un particulier, par la route du comptoir : il n'a pas le
   * droit de lire les réglages. Un échec n'empêche pas la saisie.
   */
  async readDelivery(): Promise<void> {
    try {
      this.deliverySetting.set(await this.api.delivery());
    } catch {
      this.deliverySetting.set(null);
    }
  }

  /** Les secteurs et leurs frais : un confort. Un échec n'empêche pas la saisie. */
  private async readZones(): Promise<void> {
    try {
      this.zones.set(await this.zonesService.listFor('b2c'));
    } catch {
      this.zones.set(null);
    }
  }
}
