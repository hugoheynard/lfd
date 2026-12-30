import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  NO_PICKUP_DISCOUNTS,
  type CatalogItemView,
  type DeliveryZoneView,
  type PickupAddressView,
} from '@lfd/contracts';
import type {
  AdminOrderEstimateView,
  CounterParticularCard,
  CustomerShelfPricesView,
  EventSupplyDraftView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { AdminCatalogService } from '../../commandes/catalog.service';
import { CounterParticularsService } from '../counter-particulars.service';
import { EventSupplyService } from '../event-supply.service';
import { OfferedParticularOrdersService } from '../offered-particular-orders.service';
import { ParticularOrderDraftsService } from '../particular-order-drafts.service';
import { ParticularOrderPage } from './particular-order-page';

/** Un secteur desservi, à 20 € la livraison. */
const VAL: DeliveryZoneView = {
  id: 'z',
  label: 'Val',
  postalPrefixes: ['73'],
  fee: { mode: 'amount', cents: 2000 },
};

const HALL = {
  label: '',
  ligne1: '1 rue des Lilas',
  ligne2: 'Salle B',
  codePostal: '73000',
  ville: 'Chambéry',
  pays: 'France',
};
const DRAFT: EventSupplyDraftView = {
  eventId: 'evt_1',
  eventName: 'Réveillon',
  purchaseOrderId: 'bon_1',
  number: 'BC-2026-0001',
  version: 2,
  organizerName: 'CRAZEATIVITY',
  day: '2026-12-31',
  time: '17:30',
  fulfillment: { method: 'delivery', address: HALL },
  contact: { name: 'Camille Roy', phone: '0612345678', email: null },
  orderNote: 'Réveillon — commandé par CRAZEATIVITY',
  lines: [
    { sku: 'PIZZA', label: 'Mini pizzas', saleUnit: 'piece', quantity: 42, note: '14 de chaque' },
  ],
  leftOut: [{ label: 'Service', quantity: '1 forfait', note: null, reason: 'free' }],
  blocked: null,
};
const CAMILLE: CounterParticularCard = {
  id: 'u1',
  firstName: 'Camille',
  lastName: 'Roy',
  maskedEmail: '',
  hasEmail: false,
  maskedPhone: '06 •• •• •• 78',
  connectable: false,
  noShowCount: 0,
};
const ESTIMATE: AdminOrderEstimateView = {
  amounts: {
    vatMethod: 'line_ht',
    lines: [],
    subtotalCents: 500,
    discountCents: 0,
    discountTtcCents: null,
    discounts: [],
    deliveryFeeCents: 0,
    deliveryFeeTtcCents: null,
    lateFeeCents: 0,
    lateFeeVatRatePercent: null,
    vatCents: 28,
    vatShares: [],
    pretaxCents: 500,
    totalCents: 528,
  },
  cutoff: null,
  refusal: null,
  warnings: [],
};
const PIZZA: CatalogItemView = {
  sku: 'PIZZA',
  name: 'Mini pizza',
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  family: null,
  category: null,
};
const SHELF: CustomerShelfPricesView = {
  audience: 'public',
  items: [
    {
      sku: 'PIZZA',
      unitPriceMillicents: 90_000,
      struckFromMillicents: null,
      unitPriceTtcCents: 95,
      struckFromTtcCents: null,
      lockedReason: null,
    },
  ],
};
const COUNTER: PickupAddressView = {
  ...HALL,
  id: 'comptoir',
  label: 'Comptoir',
  discounts: NO_PICKUP_DISCOUNTS,
  pickupAudiences: { b2b: true, b2c: true },
  opening: { publicOpening: { start: '08:00', end: '18:00' }, proPickup: null },
};

async function open(
  change: Partial<EventSupplyDraftView> = {},
  granted: readonly StaffPermission[] = [],
  read: () => Promise<EventSupplyDraftView> = () => Promise.resolve({ ...DRAFT, ...change }),
) {
  const place = vi.fn(() =>
    Promise.resolve({ id: 'o1', orderNumber: 'ORD-0042', totalCents: 528 }),
  );
  const search = vi.fn(() => Promise.resolve([CAMILLE]));
  const draft = vi.fn(read);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: EventSupplyService, useValue: { draft } },
      {
        provide: CounterParticularsService,
        useValue: {
          place,
          search,
          estimate: () => of(ESTIMATE),
          shelfPrices: () => Promise.resolve(SHELF),
          delivery: () => Promise.resolve({ open: true, windowMode: 'slot' }),
        },
      },
      { provide: OfferedParticularOrdersService, useValue: {} },
      { provide: DeliveryZonesService, useValue: { listFor: () => Promise.resolve([VAL]) } },
      { provide: AdminCatalogService, useValue: { list: () => Promise.resolve([PIZZA]) } },
      { provide: PickupAddressesService, useValue: { list: () => Promise.resolve([COUNTER]) } },
      // La commande d'un bon n'a pas de brouillon : tout appel ferait échouer le test.
      { provide: ParticularOrderDraftsService, useValue: {} },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(ParticularOrderPage);
  fixture.componentRef.setInput('evenement', 'evt_1');
  fixture.componentRef.setInput('bon', 'bon_1');
  const el = fixture.nativeElement as HTMLElement;
  const settle = async (ms = 0): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, ms));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  await settle();
  return { fixture, page: fixture.componentInstance, el, settle, place, search, draft };
}

describe('ParticularOrderPage — commander à l’atelier depuis un bon', () => {
  it('cherche la personne sans jamais la choisir, sous le bon et ce qui reste à la main', async () => {
    const { page, el, search, draft } = await open();
    expect(draft).toHaveBeenCalledWith('evt_1', 'bon_1');
    expect(search).toHaveBeenCalledWith('0612345678');
    expect(page['person']()).toBeNull();
    expect(el.querySelectorAll('[data-particular-card]')).toHaveLength(1);
    const summary = el.querySelector('app-event-supply-summary')?.textContent;
    expect(summary).toContain('BC-2026-0001');
    expect(summary).toContain('Commandé par CRAZEATIVITY');
    expect(summary).toContain('14 de chaque');
    expect(el.querySelector('[data-left-out]')?.textContent).toContain('Service, 1 forfait');
  });

  it('préremplit la livraison, au règlement imposé ; le créneau reste à choisir', async () => {
    const { page, el, settle, place } = await open({}, ['b2b_offer_order:write']);
    page['choose'](CAMILLE);
    await settle();
    expect(el.querySelector('app-particular-settlement, [data-offering]')).toBeNull();
    expect(el.querySelector('[data-offer-delivery]')).not.toBeNull();
    expect(el.querySelector('[data-time-hint]')?.textContent).toContain('17 h 30');
    expect(el.textContent).toContain('Créneau de livraison à saisir');

    page['route'].window.set({ start: '17:00', end: '18:00' });
    await settle(600);
    expect(el.textContent).toContain('Valeur au tarif de la boutique, non réclamée');
    expect(el.textContent).not.toMatch(/à payer|à régler/iu);

    await page['onPlace']();
    await settle();
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({
        buyerUserId: 'u1',
        fulfillmentMethod: 'delivery',
        deliveryAddress: expect.objectContaining({ ligne1: '1 rue des Lilas, Salle B' }),
        deliveryContact: { prenom: 'Camille', nom: 'Roy', telephone: '0612345678' },
        requestedDeliveryDate: '2026-12-31',
        note: 'Réveillon — commandé par CRAZEATIVITY',
        settlement: {
          venue: 'billed_outside',
          eventId: 'evt_1',
          eventPurchaseOrderId: 'bon_1',
        },
        lines: [{ sku: 'PIZZA', quantity: 42 }],
      }),
      expect.any(String),
    );

    const placed = el.querySelector('[data-supply-placed]');
    expect(placed?.textContent).toContain('ORD-0042');
    expect(placed?.textContent).toContain('Aucun e-mail n’est parti au client');
    expect(placed?.textContent).toContain('Service, 1 forfait');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    placed?.querySelector<HTMLElement>('[data-finish]')?.click();
    expect(navigate).toHaveBeenCalledWith('/evenements/evt_1?onglet=commandes');
  });

  it('un contact sur place à moitié rempli retient la validation', async () => {
    const { page, el, settle } = await open();
    page['choose'](CAMILLE);
    page['supply'].contact.update((contact) => ({ ...contact, telephone: '' }));
    await settle();
    expect(el.textContent).toContain('Contact sur place à compléter');
  });

  it('un point fermé aux particuliers se rechoisit : jamais le seul ouvert à sa place', async () => {
    const pickup = (pickupAddressId: string): Partial<EventSupplyDraftView> => ({
      fulfillment: { method: 'pickup', pickupAddressId, pickupName: 'Labo' },
    });
    // L'heure est sur le bon : aucun créneau ne se propose à sa place.
    const reachable = await open(pickup('comptoir'));
    reachable.page['choose'](CAMILLE);
    await reachable.settle();
    expect(reachable.page['route'].window()).toBeNull();
    const closed = await open(pickup('labo'));
    expect(closed.page['route'].pickupId()).toBe('');
    // Et l'acheminement ne prend pas d'office le seul point ouvert.
    closed.page['choose'](CAMILLE);
    await closed.settle();
    expect(closed.page['route'].fulfillment()?.pickupAddressId).toBeNull();
    expect((await open(pickup('comptoir'))).page['route'].pickupId()).toBe('comptoir');
  });

  it('bloqué, le bon dit pourquoi et n’ouvre ni la personne ni le panier', async () => {
    const { el } = await open({ blocked: 'Le bon est annulé : émettez-en un nouveau.' });
    expect(el.querySelector('[data-supply-blocked]')?.textContent).toContain('émettez-en');
    expect(el.querySelector('app-particular-picker, app-particular-cart')).toBeNull();
  });

  it('un bon illisible n’ouvre pas une saisie ordinaire', async () => {
    const { el } = await open({}, [], () => Promise.reject(new Error('panne')));
    expect(el.textContent).toContain('Le bon de commande n’a pas pu être lu');
    expect(el.querySelector('app-particular-picker')).toBeNull();
  });
});
