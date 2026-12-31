import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  NO_PICKUP_DISCOUNTS,
  type CatalogItemView,
  type DeliveryZoneView,
  type PickupAddressView,
} from '@lfd/contracts';
import {
  type AdminOrderEstimateView,
  type CounterParticularCard,
  type CounterParticularDeliveryView,
  type CustomerShelfPricesView,
  type StaffPermission,
} from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { AdminCatalogService } from '../../commandes/catalog.service';
import { CounterParticularsService } from '../counter-particulars.service';
import { OfferedParticularOrdersService } from '../offered-particular-orders.service';
import { OTHER_APP_CHOICE } from '../particular-settlement-draft';
import { ThirdPartyAppsService } from '../../reglages/commandes/third-party-apps.service';
import { ParticularOrderDraftsService } from '../particular-order-drafts.service';
import { ParticularOrderPage } from './particular-order-page';

/** Un secteur desservi, à 20 € la livraison. */
const VAL: DeliveryZoneView = {
  id: 'z',
  label: 'Val',
  postalPrefixes: ['73'],
  fee: { mode: 'amount', cents: 2000 },
};

function point(id: string, b2c = true): PickupAddressView {
  return {
    id,
    label: id,
    ligne1: '1 rue',
    ligne2: '',
    codePostal: '73000',
    ville: 'Chambéry',
    pays: 'FR',
    discounts: NO_PICKUP_DISCOUNTS,
    pickupAudiences: { b2b: true, b2c },
    opening: { publicOpening: { start: '08:00', end: '10:00' }, proPickup: null },
  };
}

const JEANNE: CounterParticularCard = {
  id: 'u1',
  firstName: 'Jeanne',
  lastName: '',
  maskedEmail: 'j***@exemple.fr',
  maskedPhone: '',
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

/** Offerte, motif écrit : total nul, et la valeur offerte que le serveur rend. */
const OFFERED_ESTIMATE: AdminOrderEstimateView = {
  ...ESTIMATE,
  amounts:
    ESTIMATE.amounts === null
      ? null
      : { ...ESTIMATE.amounts, totalCents: 0, offeredTotalCents: 528 },
};

function catalogItem(sku: string, name: string): CatalogItemView {
  return { sku, name, unitPriceMillicents: 100_000, vatRate: 5.5, family: null, category: null };
}

/** Le catalogue de l'équipe : un article ouvert, un article réservé aux pros. */
const CATALOGUE = [catalogItem('OPEN', 'Croissant'), catalogItem('PRO', 'Pain réservé')];

/** Le rayon public : le seul croissant, à son TTC barré par une promotion publique. */
const SHELF: CustomerShelfPricesView = {
  audience: 'public',
  items: [
    {
      sku: 'OPEN',
      unitPriceMillicents: 90_000,
      struckFromMillicents: 100_000,
      unitPriceTtcCents: 95,
      struckFromTtcCents: 106,
      lockedReason: null,
    },
  ],
};

function mount(
  granted: readonly StaffPermission[] = ['handover_counter:read'],
  shelfPrices: () => Promise<CustomerShelfPricesView> = () => Promise.resolve(SHELF),
  delivery: () => Promise<CounterParticularDeliveryView> = () =>
    Promise.resolve({ open: true, windowMode: 'slot' }),
) {
  const place = vi.fn(() => Promise.resolve({ id: 'o1', orderNumber: 'CMD-1', totalCents: 528 }));
  const estimate = vi.fn(() => of(ESTIMATE));
  const offeredEstimate = vi.fn(() => of(OFFERED_ESTIMATE));
  const offeredPlace = vi.fn(() =>
    Promise.resolve({ id: 'o2', orderNumber: 'CMD-2', totalCents: 0, offeredTotalCents: 528 }),
  );
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: CounterParticularsService,
        useValue: { place, estimate, shelfPrices, delivery, search: vi.fn() },
      },
      {
        provide: OfferedParticularOrdersService,
        useValue: { estimate: offeredEstimate, place: offeredPlace },
      },
      { provide: DeliveryZonesService, useValue: { listFor: () => Promise.resolve([VAL]) } },
      { provide: AdminCatalogService, useValue: { list: () => Promise.resolve(CATALOGUE) } },
      {
        provide: PickupAddressesService,
        useValue: { list: () => Promise.resolve([point('a'), point('b'), point('pro', false)]) },
      },
      { provide: ThirdPartyAppsService, useValue: { list: () => Promise.resolve([]) } },
      {
        provide: ParticularOrderDraftsService,
        useValue: {
          list: () => Promise.resolve([]),
          find: () => Promise.resolve(null),
        },
      },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(ParticularOrderPage);
  // Le comptoir a ouvert la saisie depuis son point « b » (`?retour=/comptoir&point=b`).
  fixture.componentRef.setInput('retour', '/comptoir');
  fixture.componentRef.setInput('point', 'b');
  return { fixture, place, estimate, offeredEstimate, offeredPlace };
}

async function settle(fixture: ComponentFixture<ParticularOrderPage>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('ParticularOrderPage — la commande d’un particulier au comptoir', () => {
  it('commence par chercher la personne, et ne propose que les points des particuliers', async () => {
    const { fixture } = mount();
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-particular-picker')).not.toBeNull();
    expect(fixture.componentInstance['readings'].pickups().map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('prend par défaut le point du comptoir qui saisit', async () => {
    const { fixture } = mount();
    await settle(fixture);
    expect(fixture.componentInstance['route'].pickupId()).toBe('b');
  });

  it('note la commande sous une clé d’intention, au total du devis, puis la confirme', async () => {
    const { fixture, place } = mount();
    await settle(fixture);
    const page = fixture.componentInstance;
    page['choose'](JEANNE);
    page['cart'].add({ sku: 'S1', name: 'Baguette', unitPriceMillicents: 100_000 }, 2);
    page['route'].window.set({ start: '08:00', end: '09:00' });
    fixture.detectChanges();
    TestBed.tick();
    // L'accalmie du devis (400 ms), en vrai temps.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(page['estimateReady']()).toBe(true);

    await page['onPlace']();
    fixture.detectChanges();

    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({
        buyerUserId: 'u1',
        fulfillmentMethod: 'pickup',
        pickupAddressId: 'b',
        settlement: { venue: 'shop_till' },
        expectedTotalCents: 528,
      }),
      expect.any(String),
    );
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-placed]')?.textContent).toContain('CMD-1');
    expect(el.querySelector('[data-placed-link]')?.getAttribute('href')).toBe('/commandes/o1');
  });

  it('au client suivant, garde le mode et l’application, mais vide la référence', async () => {
    const { fixture, place } = mount();
    await settle(fixture);
    const page = fixture.componentInstance;
    page['choose'](JEANNE);
    page['cart'].add({ sku: 'S1', name: 'Bûche', unitPriceMillicents: 100_000 }, 1);
    page['route'].window.set({ start: '08:00', end: '09:00' });
    const draft = page['settlementDraft'];
    draft.mode.set('third_party_app');
    draft.appChoice.set(OTHER_APP_CHOICE);
    draft.otherName.set('Weezevent');
    draft.reference.set('WZ-1');
    fixture.detectChanges();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 600));
    await page['onPlace']();
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({
        settlement: { venue: 'third_party_app', appName: 'Weezevent', orderReference: 'WZ-1' },
      }),
      expect.any(String),
    );

    page['next']();
    page['choose'](JEANNE);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(draft.mode()).toBe('third_party_app');
    expect(draft.appChoice()).toBe(OTHER_APP_CHOICE);
    expect(draft.otherName()).toBe('Weezevent');
    expect(draft.reference()).toBe('');
  });

  it('ne propose que son rayon, à son TTC — jamais un article réservé aux pros', async () => {
    const { fixture } = mount();
    await settle(fixture);
    fixture.componentInstance['choose'](JEANNE);
    await settle(fixture);

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance['readings'].catalogue().map((item) => item.sku)).toEqual([
      'OPEN',
    ]);
    expect(el.textContent).toContain('Croissant');
    expect(el.textContent).not.toContain('Pain réservé');
    expect(el.textContent).toContain('0,95');
    expect(el.querySelector('[data-list-prices]')).toBeNull();
  });

  it('sans son rayon, n’ouvre pas la saisie : jamais le catalogue entier en repli', async () => {
    const { fixture } = mount(['handover_counter:read'], () => Promise.reject(new Error('503')));
    await settle(fixture);

    expect(fixture.componentInstance['state']()).toBe('error');
    expect(fixture.componentInstance['readings'].catalogue()).toEqual([]);
  });
});

describe('ParticularOrderPage — livrer une commande déjà réglée (Hugo, 2026-12-29)', () => {
  async function delivering(granted: readonly StaffPermission[]) {
    const mounted = mount(granted);
    await settle(mounted.fixture);
    const page = mounted.fixture.componentInstance;
    page['choose'](JEANNE);
    page['cart'].add({ sku: 'S1', name: 'Buffet', unitPriceMillicents: 100_000 }, 1);
    page['settlementDraft'].mode.set('shop_till_prepaid');
    page['route'].method.set('delivery');
    page['route'].patchAddress({ ligne1: '1 rue', codePostal: '73150', ville: 'Val' });
    page['route'].window.set({ start: '17:30', end: '18:30' });
    mounted.fixture.detectChanges();
    return { ...mounted, page };
  }

  it('part en livraison à l’adresse dictée, livraison offerte si elle est cochée', async () => {
    const { page } = await delivering(['b2b_offer_order:write']);
    expect(page['entry'].request()?.payload).toMatchObject({
      offered: false,
      payload: {
        fulfillmentMethod: 'delivery',
        pickupAddressId: null,
        settlement: { venue: 'shop_till_prepaid' },
      },
    });
    expect(page['entry'].request()?.payload.payload).not.toHaveProperty('offerDelivery');

    page['entry'].offer.offerDelivery.set(true);
    expect(page['entry'].request()?.payload.payload).toHaveProperty('offerDelivery', true);
  });

  it('sans le droit d’offrir, livre sans pouvoir offrir la livraison', async () => {
    const { fixture, page } = await delivering([]);
    page['entry'].offer.offerDelivery.set(true);
    fixture.detectChanges();

    expect(page['entry'].request()?.payload.payload).not.toHaveProperty('offerDelivery');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-delivery-street]')).not.toBeNull();
    expect(el.querySelector('[data-offer-delivery]')).toBeNull();
  });

  /** Régression : le comptoir envoyait une heure de début que le mode « échéance » refuse. */
  it('à échéance, ne demande et n’envoie que l’heure limite', async () => {
    const { fixture, page } = await delivering([]);
    page['readings'].deliverySetting.set({ open: true, windowMode: 'deadline' });
    page['route'].window.set({ start: null, end: '18:30' });
    fixture.detectChanges();

    expect(page['entry'].request()?.payload.payload).toMatchObject({
      requestedWindow: { start: null, end: '18:30' },
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-slot-start]')).toBeNull();
    expect(el.querySelector('[data-deadline-other]')).not.toBeNull();
  });

  it('à payer au retrait, elle reste un retrait', async () => {
    const { fixture, page } = await delivering([]);
    page['settlementDraft'].mode.set('shop_till');
    fixture.detectChanges();
    // L'heure de la livraison ne devient pas celle du retrait : un créneau se propose.
    expect(page['route'].window()).toEqual({ start: '08:00', end: '09:00' });
    expect(page['route'].windowProposed()).toBe(true);
    page['route'].window.set({ start: '08:00', end: '09:00' });
    fixture.detectChanges();

    expect(page['entry'].request()?.payload.payload).toMatchObject({ fulfillmentMethod: 'pickup' });
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-method]')).toBeNull();
  });
});

describe('ParticularOrderPage — offrir la commande (O7c)', () => {
  it('sans le droit d’offrir, la saisie n’en propose rien', async () => {
    const { fixture } = mount();
    await settle(fixture);
    fixture.componentInstance['choose'](JEANNE);
    await settle(fixture);

    expect(fixture.componentInstance['offer']()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-offering]')).toBeNull();
  });

  /**
   * Régression : l'écran proposait de livrer une offerte sans lire le réglage
   * général ; le refus n'arrivait qu'au devis (2026-12-26).
   */
  it('ne propose la livraison que si le réglage l’ouvre aux particuliers', async () => {
    const rights = ['b2b_offer_order:write'] as const;
    const delivery = vi.fn(() =>
      Promise.resolve<CounterParticularDeliveryView>({ open: false, windowMode: 'slot' }),
    );
    const { fixture } = mount(rights, undefined, delivery);
    await settle(fixture);
    const page = fixture.componentInstance;
    expect(page['readings'].deliveryClosedReason()).toContain('pas ouverte à l’équipe');

    // Rouverte entre deux clients : le suivant la retrouve.
    delivery.mockResolvedValue({ open: true, windowMode: 'slot' });
    page['next']();
    await settle(fixture);
    expect(page['readings'].deliveryClosedReason()).toBeNull();
  });

  it('réglage illisible : la saisie s’ouvre, en retrait seulement', async () => {
    const { fixture } = mount(['b2b_offer_order:write'], undefined, () =>
      Promise.reject(new Error('503')),
    );
    await settle(fixture);
    expect(fixture.componentInstance['state']()).toBe('ready');
    expect(fixture.componentInstance['readings'].deliveryClosedReason()).toContain(
      'pas pu être lu',
    );
  });

  it('avec le droit, offre par la route offerte : motif, total nul, valeur offerte', async () => {
    const { fixture, place, offeredEstimate, offeredPlace } = mount([
      'handover_counter:read',
      'b2b_offer_order:write',
    ]);
    await settle(fixture);
    const page = fixture.componentInstance;
    page['choose'](JEANNE);
    page['cart'].add({ sku: 'S1', name: 'Baguette', unitPriceMillicents: 100_000 }, 2);
    page['route'].window.set({ start: '08:00', end: '09:00' });
    const offer = page['offer']();
    offer?.offering.set(true);
    offer?.nature.set('tasting');
    offer?.note.set('Dégustation au salon');
    fixture.detectChanges();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(offeredEstimate).toHaveBeenCalled();
    expect(page['estimateReady']()).toBe(true);

    await page['onPlace']();
    fixture.detectChanges();

    expect(place).not.toHaveBeenCalled();
    expect(offeredPlace).toHaveBeenCalledWith(
      expect.objectContaining({
        buyerUserId: 'u1',
        offer: { nature: 'tasting', note: 'Dégustation au salon', notifyCustomer: false },
        expectedTotalCents: 0,
      }),
      expect.any(String),
    );
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-placed-offered]')).not.toBeNull();
    expect(el.querySelector('[data-placed]')?.textContent).toContain('5,28');
  });
});
