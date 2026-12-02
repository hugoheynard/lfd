import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type CompanyAddressesView,
  type DeliveryAddressView,
  type DeliveryDayWindowsView,
  instantToLocal,
} from '@lfd/contracts';
import { CompanyAddressesCard } from '@lfd/b2b-ui/company';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { TOMMEUSES } from '../../../client/mon-compte/account.fixture';
import { ServicePoints } from '../../../client/shop/pickup-points.store';
import { ShopClock } from '../../../client/shop/shop-clock';
import { AddressesService } from '../../entreprises/addresses.service';
import { PickupAddressesService } from '../../entreprises/pickup-addresses.service';
import { AdressesSection } from './adresses-section';

/** Aujourd'hui à Paris — relatif à maintenant, jamais un jour du calendrier. */
const TODAY = instantToLocal(new Date()).day;

/**
 * Une adresse SANS fenêtre du commercial : hors zone générée, la carte la dit
 * « pas utilisable » ; en zone générée, la grille de la zone lui en donne.
 */
function address(id: string, codePostal: string): DeliveryAddressView {
  return {
    id,
    label: 'Chalet',
    ligne1: '12 chemin des Barmettes',
    ligne2: '',
    codePostal,
    ville: "Val d'Isère",
    pays: 'France',
    isDefault: id === 'a',
    procedureStepCount: 0,
    depositAllowed: false,
    specs: {
      note: '',
      slotList: { mode: 'everyday', slots: [] },
      deliveryContact: null,
      gps: null,
      signatureRequired: null,
    },
  };
}

const GENERATED: DeliveryDayWindowsView = {
  zoneId: 'z1',
  source: 'generated',
  slots: [],
  deadlines: ['06:00'],
};
const COMMERCIAL: DeliveryDayWindowsView = { zoneId: 'z2', source: 'commercial' };

const isWindowsRoute = (url: string): boolean => url.endsWith('/delivery-zones/windows');

function boot(deliveries: readonly DeliveryAddressView[], openToB2b = true) {
  const view = signal<CompanyAddressesView | null>({ billing: null, deliveries });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [AdressesSection],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AddressesService, useValue: { view, loadFor: (): void => undefined } },
      { provide: PickupAddressesService, useValue: { preselectedPickup: signal(null) } },
      {
        provide: ServicePoints,
        useValue: {
          hydrate: (): Promise<void> => Promise.resolve(),
          deliveryAvailability: signal({ openToB2b, openToB2c: true, windowMode: 'deadline' }),
        },
      },
      { provide: ShopClock, useValue: { now: signal(new Date()) } },
      { provide: FoldPanelHostService, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(AdressesSection);
  fixture.componentRef.setInput('company', TOMMEUSES);
  fixture.detectChanges();
  return { fixture, http: TestBed.inject(HttpTestingController) };
}

/** Répond à chaque lecture de zone selon son code postal ; rend les codes demandés. */
function answer(http: HttpTestingController, byCode: Record<string, DeliveryDayWindowsView>) {
  return http
    .match((req) => isWindowsRoute(req.url))
    .map((request) => {
      const code = request.request.params.get('postalCode') ?? '';
      expect(request.request.params.get('day')).toBe(TODAY);
      request.flush(byCode[code] ?? COMMERCIAL);
      return code;
    });
}

const card = (fixture: ComponentFixture<AdressesSection>): CompanyAddressesCard =>
  fixture.debugElement.query(By.directive(CompanyAddressesCard))
    .componentInstance as CompanyAddressesCard;

/** Le texte de la carte de l'unique adresse, une fois sa zone lue. */
function cardText(codePostal: string, zone: DeliveryDayWindowsView): string {
  const { fixture, http } = boot([address('a', codePostal)]);
  answer(http, { [codePostal]: zone });
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('AdressesSection — fenêtres remplacées par la zone', () => {
  it('passe à la carte les adresses dont la zone génère ses fenêtres', () => {
    const { fixture, http } = boot([address('a', '73150'), address('b', '73320')]);

    expect(answer(http, { '73150': GENERATED })).toEqual(['73150', '73320']);
    fixture.detectChanges();

    expect([...card(fixture).replacedWindowsAddressIds()]).toEqual(['a']);
    http.verify();
  });

  it('une adresse en zone générée n’est plus dite « pas utilisable »', () => {
    expect(cardText('73150', GENERATED)).not.toContain('pas utilisable');
    // Le témoin : la même adresse hors zone générée l'est encore.
    expect(cardText('73150', COMMERCIAL)).toContain('pas utilisable');
  });

  it('lit chaque code postal une seule fois', () => {
    const { http } = boot([address('a', '73150'), address('b', '73150')]);

    expect(answer(http, {})).toEqual(['73150']);
    http.verify();
  });

  it('une lecture en échec laisse les adresses telles quelles', () => {
    const { fixture, http } = boot([address('a', '73150')]);
    http
      .expectOne((req) => isWindowsRoute(req.url))
      .flush('panne', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    expect(card(fixture).replacedWindowsAddressIds().size).toBe(0);
  });

  it('ne lit rien quand la livraison est fermée aux pros', () => {
    const { http } = boot([address('a', '73150')], false);

    http.expectNone((req) => isWindowsRoute(req.url));
  });
});
