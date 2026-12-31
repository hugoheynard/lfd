import { computed, inject, signal } from '@angular/core';
import {
  audienceOf,
  DEFAULT_DELIVERY_AVAILABILITY,
  type AdminBackorderView,
  type DeliveryAvailabilityView,
  type DeliveryZoneView,
  type PickupAddressView,
} from '@lfd/contracts';

import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import type {
  OrderEntryBuyer,
  OrderEntryCustomer,
} from '../nouvelle-commande/order-entry-customer';
import { CommercialOrderEntrySource } from '../order-entry-sources';
import { AdminOrdersService } from '../orders.service';

/** Ce que l'écran a lu, ou pourquoi ce reliquat ne s'ouvre pas. */
export type BackorderOpening = OpenedBackorder | { readonly refusal: string };

interface OpenedBackorder {
  readonly backorder: AdminBackorderView;
  readonly company: OrderEntryCustomer;
  readonly pickups: readonly PickupAddressView[];
  readonly zones: readonly DeliveryZoneView[];
  readonly deliveryAvailability: DeliveryAvailabilityView;
}

/**
 * **Ce que la transformation d'un reliquat lit au serveur** : le reliquat, sa société, ses
 * points, ses zones. À créer dans un contexte d'injection.
 */
export class BackorderReadings {
  private readonly orders = inject(AdminOrdersService);
  private readonly customers = inject(CommercialOrderEntrySource);
  private readonly pickupsService = inject(PickupAddressesService);
  private readonly zonesService = inject(DeliveryZonesService);

  readonly backorder = signal<AdminBackorderView | null>(null);
  private readonly company = signal<OrderEntryCustomer | null>(null);
  readonly pickups = signal<readonly PickupAddressView[]>([]);
  readonly zones = signal<readonly DeliveryZoneView[]>([]);
  readonly deliveryAvailability = signal<DeliveryAvailabilityView>(DEFAULT_DELIVERY_AVAILABILITY);

  readonly addresses = computed(() => this.company()?.addresses ?? []);
  readonly audience = computed(() => audienceOf(this.company()?.status ?? null));
  readonly buyers = computed<readonly OrderEntryBuyer[]>(() => this.company()?.buyers ?? []);
  readonly preferredPickupId = computed(() => this.company()?.preferredPickupId ?? null);
  readonly settlesOnAccount = computed(() => this.company()?.settlesOnAccount ?? false);
  readonly payerIsPublic = computed(() => this.company()?.payerIsPublic ?? false);
  /** Un de nos restaurants : la commande sera interne, sans facturation — rien à choisir. */
  readonly payerIsInHouse = computed(() => this.company()?.payerIsInHouse ?? false);

  /**
   * Lit tout, sans rien poser : la page le pose par `show`.
   *
   * @throws l'erreur du serveur, que la page montre.
   */
  async open(orderId: string): Promise<BackorderOpening> {
    const backorder = (await this.orders.byId(orderId)).backorder ?? null;
    if (backorder === null) {
      return { refusal: 'Cette commande n’a pas de reliquat.' };
    }
    if (backorder.state !== 'open') {
      return { refusal: 'Ce reliquat est déjà transformé ou abandonné.' };
    }
    const companyId = backorder.company?.id ?? null;
    if (companyId === null) {
      return { refusal: 'Le reliquat d’un particulier ne se transforme pas ici.' };
    }
    const customer = this.customers.customer(companyId);
    const [company, pickups, zones, deliveryAvailability] = await Promise.all([
      customer,
      this.pickupsService.listFor(companyId),
      customer.then((found) => this.zonesService.listFor(audienceOf(found?.status ?? null))),
      this.customers.deliveryAvailability().catch(() => DEFAULT_DELIVERY_AVAILABILITY),
    ]);
    if (company === undefined) {
      return { refusal: 'Le compte du reliquat n’a pas pu être lu.' };
    }
    return { backorder, company, pickups, zones, deliveryAvailability };
  }

  show(opened: OpenedBackorder): void {
    this.company.set(opened.company);
    this.pickups.set(opened.pickups);
    this.zones.set(opened.zones);
    this.deliveryAvailability.set(opened.deliveryAvailability);
    this.backorder.set(opened.backorder);
  }
}
