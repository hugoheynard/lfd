import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type DeliveryDayWindowsView, instantToLocal } from '@lfd/contracts';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { DAY_WINDOWS_FRESH_MS, DeliveryDayWindowsGateway } from './delivery-day-windows.gateway';
import { ShopClock } from './shop-clock';

/** Le jour lu — relatif à maintenant, jamais un jour du calendrier. */
const DAY = instantToLocal(new Date()).day;

const GRID: DeliveryDayWindowsView = {
  zoneId: 'z1',
  source: 'generated',
  slots: [{ start: '06:00', end: '07:00' }],
  deadlines: ['06:00', '07:00'],
};

const isWindowsRoute = (url: string): boolean => url.endsWith('/delivery-zones/windows');

describe('DeliveryDayWindowsGateway', () => {
  let gateway: DeliveryDayWindowsGateway;
  let http: HttpTestingController;
  const now = signal(new Date());

  beforeEach(() => {
    now.set(new Date());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ShopClock, useValue: { now } },
      ],
    });
    gateway = TestBed.inject(DeliveryDayWindowsGateway);
    http = TestBed.inject(HttpTestingController);
  });

  async function answered(view: DeliveryDayWindowsView = GRID): Promise<DeliveryDayWindowsView> {
    const reading = firstValueFrom(gateway.read('73150', DAY));
    const request = http.expectOne((req) => isWindowsRoute(req.url));
    expect(request.request.params.get('postalCode')).toBe('73150');
    expect(request.request.params.get('day')).toBe(DAY);
    request.flush(view);
    return reading;
  }

  it('rend la réponse du serveur telle quelle', async () => {
    await expect(answered()).resolves.toEqual(GRID);
    http.verify();
  });

  it('une réponse récente se resert sans relire', async () => {
    await answered();
    now.set(new Date(now().getTime() + DAY_WINDOWS_FRESH_MS - 1));

    await expect(firstValueFrom(gateway.read('73150', DAY))).resolves.toEqual(GRID);
    http.verify();
  });

  it('une réponse vieillie se relit : la grille changée au back-office atteint l’onglet ouvert', async () => {
    await answered({ zoneId: 'z1', source: 'commercial' });
    now.set(new Date(now().getTime() + DAY_WINDOWS_FRESH_MS));

    await expect(answered(GRID)).resolves.toEqual(GRID);
    http.verify();
  });

  it('une lecture en vol se partage : un seul appel pour deux lecteurs', async () => {
    const first = firstValueFrom(gateway.read('73150', DAY));
    const second = firstValueFrom(gateway.read('73150', DAY));
    http.expectOne((req) => isWindowsRoute(req.url)).flush(GRID);

    await expect(Promise.all([first, second])).resolves.toEqual([GRID, GRID]);
    http.verify();
  });

  it('un échec se lit comme une zone commerciale, et ne se garde pas', async () => {
    const failed = firstValueFrom(gateway.read('73150', DAY));
    http
      .expectOne((req) => isWindowsRoute(req.url))
      .flush('panne', { status: 503, statusText: 'Service Unavailable' });
    await expect(failed).resolves.toEqual({ zoneId: null, source: 'commercial' });

    await expect(answered()).resolves.toEqual(GRID);
    http.verify();
  });

  it('un autre code postal est une autre lecture', async () => {
    await answered();
    void firstValueFrom(gateway.read('73320', DAY));
    expect(http.match((req) => isWindowsRoute(req.url))).toHaveLength(1);
  });
});
