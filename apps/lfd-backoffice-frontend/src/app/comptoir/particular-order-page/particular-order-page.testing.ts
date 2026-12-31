import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NO_PICKUP_DISCOUNTS, type DeliveryZoneView, type PickupAddressView } from '@lfd/contracts';
import type {
  AdminOrderEstimateView,
  CounterParticularCard,
  CounterParticularOrderEstimatePayload,
  CounterParticularOrderPayload,
  CounterParticularPastOrderView,
  CounterParticularPlacedOrderResponse,
  CustomerShelfPriceView,
  OfferedParticularOrderEstimatePayload,
  OfferedParticularOrderPayload,
  OfferedParticularPlacedOrderResponse,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { of, type Observable } from 'rxjs';
import { vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { AdminCatalogService } from '../../commandes/catalog.service';
import { ThirdPartyAppsService } from '../../reglages/commandes/third-party-apps.service';
import { CounterParticularsService } from '../counter-particulars.service';
import { OfferedParticularOrdersService } from '../offered-particular-orders.service';
import { ParticularOrderDraftsService } from '../particular-order-drafts.service';
import { ParticularOrderPage } from './particular-order-page';

/** Le décor des specs de la saisie particulier : une personne, un point, deux articles. */

/** Un secteur desservi, à 20 € la livraison. */
const VAL: DeliveryZoneView = {
  id: 'z',
  label: 'Val',
  postalPrefixes: ['73'],
  fee: { mode: 'amount', cents: 2000 },
};

const POINT: PickupAddressView = {
  id: 'a',
  label: 'Labo',
  ligne1: '1 rue',
  ligne2: '',
  codePostal: '73000',
  ville: 'Chambéry',
  pays: 'FR',
  discounts: NO_PICKUP_DISCOUNTS,
  pickupAudiences: { b2b: true, b2c: true },
  opening: { publicOpening: { start: '08:00', end: '10:00' }, proPickup: null },
};

export const JEANNE: CounterParticularCard = {
  id: 'u1',
  firstName: 'Jeanne',
  lastName: '',
  maskedEmail: 'j***@exemple.fr',
  maskedPhone: '',
  connectable: false,
  noShowCount: 0,
};

export function estimateOf(totalCents: number): AdminOrderEstimateView {
  return {
    amounts: {
      vatMethod: 'line_ht',
      lines: [],
      subtotalCents: totalCents,
      discountCents: 0,
      discountTtcCents: null,
      discounts: [],
      deliveryFeeCents: 0,
      deliveryFeeTtcCents: null,
      lateFeeCents: 0,
      lateFeeVatRatePercent: null,
      vatCents: 0,
      vatShares: [],
      pretaxCents: totalCents,
      totalCents,
    },
    cutoff: null,
    refusal: null,
    warnings: [],
  };
}

/** L'accalmie du devis (400 ms), en vrai temps. */
export const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 500));

/** Ce qui change du décor : son rayon, ses commandes passées, le point du comptoir. */
export interface ParticularScene {
  readonly shelf?: readonly CustomerShelfPriceView[];
  readonly pastOrders?: () => Promise<readonly CounterParticularPastOrderView[]>;
  readonly point?: string;
}

/** La page ouverte sur Jeanne et deux baguettes, sans devis encore demandé. */
export async function openedFor(
  first: () => Observable<AdminOrderEstimateView>,
  granted: readonly StaffPermission[] = [],
  scene: ParticularScene = {},
) {
  const estimate =
    vi.fn<(body: CounterParticularOrderEstimatePayload) => Observable<AdminOrderEstimateView>>(
      first,
    );
  const place = vi.fn<
    (
      body: CounterParticularOrderPayload,
      key: string,
    ) => Promise<CounterParticularPlacedOrderResponse>
  >((body) =>
    Promise.resolve({ id: 'o1', orderNumber: 'CMD-1', totalCents: body.expectedTotalCents }),
  );
  const offeredEstimate = vi.fn<
    (body: OfferedParticularOrderEstimatePayload) => Observable<AdminOrderEstimateView>
  >(() => of(estimateOf(0)));
  const offeredPlace = vi.fn<
    (
      body: OfferedParticularOrderPayload,
      key: string,
    ) => Promise<OfferedParticularPlacedOrderResponse>
  >(() =>
    Promise.resolve({ id: 'o2', orderNumber: 'CMD-2', totalCents: 0, offeredTotalCents: 2000 }),
  );
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: CounterParticularsService,
        useValue: {
          place,
          estimate,
          shelfPrices: () => Promise.resolve({ audience: 'public', items: scene.shelf ?? [] }),
          pastOrders: scene.pastOrders ?? (() => Promise.resolve([])),
          habits: () => Promise.resolve([]),
          delivery: () => Promise.resolve({ open: true, windowMode: 'slot' }),
        },
      },
      {
        provide: OfferedParticularOrdersService,
        useValue: { estimate: offeredEstimate, place: offeredPlace },
      },
      { provide: DeliveryZonesService, useValue: { listFor: () => Promise.resolve([VAL]) } },
      { provide: AdminCatalogService, useValue: { list: () => Promise.resolve([]) } },
      { provide: PickupAddressesService, useValue: { list: () => Promise.resolve([POINT]) } },
      { provide: ThirdPartyAppsService, useValue: { list: () => Promise.resolve([]) } },
      {
        provide: ParticularOrderDraftsService,
        useValue: { list: () => Promise.resolve([]), find: () => Promise.resolve(null) },
      },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(ParticularOrderPage);
  if (scene.point !== undefined) {
    fixture.componentRef.setInput('point', scene.point);
  }
  await fixture.whenStable();
  const page = fixture.componentInstance;
  page['choose'](JEANNE);
  page['cart'].add({ sku: 'S1', name: 'Baguette', unitPriceMillicents: 100_000 }, 2);
  page['route'].window.set({ start: '08:00', end: '09:00' });
  const quoted = async (): Promise<void> => {
    fixture.detectChanges();
    TestBed.tick();
    await settled();
    fixture.detectChanges();
  };
  return {
    fixture,
    page,
    el: fixture.nativeElement as HTMLElement,
    estimate,
    place,
    offeredEstimate,
    offeredPlace,
    quoted,
  };
}
