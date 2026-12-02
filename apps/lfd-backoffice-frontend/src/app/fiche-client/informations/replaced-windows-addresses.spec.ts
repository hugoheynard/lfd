import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { DeliveryAddressView, DeliveryDayWindowsView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';
import { ReplacedWindowsAddresses } from './replaced-windows-addresses';

const address = (id: string, codePostal: string): DeliveryAddressView => ({
  id,
  label: '',
  ligne1: '1 rue',
  ligne2: '',
  codePostal,
  ville: 'Ville',
  pays: 'France',
  isDefault: false,
  procedureStepCount: 0,
  depositAllowed: false,
  specs: {
    note: '',
    slotList: { mode: 'everyday', slots: [] },
    deliveryContact: null,
    gps: null,
    signatureRequired: false,
  },
});

class FakeZones {
  readonly asked: string[] = [];
  constructor(private readonly answers: Record<string, DeliveryDayWindowsView | 'fail'>) {}

  dayWindows(postalCode: string): Promise<DeliveryDayWindowsView> {
    this.asked.push(postalCode);
    const answer = this.answers[postalCode] ?? { zoneId: null, source: 'commercial' };
    return answer === 'fail' ? Promise.reject(new Error('hors ligne')) : Promise.resolve(answer);
  }
}

async function settle(
  answers: Record<string, DeliveryDayWindowsView | 'fail'>,
  deliveries: readonly DeliveryAddressView[],
): Promise<{ ids: ReadonlySet<string>; zones: FakeZones }> {
  const zones = new FakeZones(answers);
  TestBed.configureTestingModule({
    providers: [ReplacedWindowsAddresses, { provide: DeliveryZonesService, useValue: zones }],
  });
  const reader = TestBed.inject(ReplacedWindowsAddresses);
  const list = signal(deliveries);
  TestBed.runInInjectionContext(() => reader.follow(list));
  TestBed.tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { ids: reader.ids(), zones };
}

const GENERATED: DeliveryDayWindowsView = {
  zoneId: 'zone_1',
  source: 'generated',
  slots: [],
  deadlines: [],
};

describe('ReplacedWindowsAddresses — les adresses en zone générée', () => {
  it('ne retient que les adresses dont le code postal tombe dans une zone générée', async () => {
    const { ids } = await settle({ '73150': GENERATED }, [
      address('a', '73150'),
      address('b', '92100'),
    ]);

    expect([...ids]).toEqual(['a']);
  });

  it('lit chaque code postal une seule fois', async () => {
    const { zones } = await settle({}, [address('a', '73150'), address('b', '73150')]);

    expect(zones.asked).toEqual(['73150']);
  });

  it('une lecture en échec laisse l’adresse telle quelle', async () => {
    const { ids } = await settle({ '73150': 'fail' }, [address('a', '73150')]);

    expect(ids.size).toBe(0);
  });
});
