import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { DeliveryAddressView, PostalCodeWindowSourceView } from '@lfd/contracts';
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

type Answer = 'generated' | 'commercial';

class FakeZones {
  readonly asked: (readonly string[])[] = [];
  constructor(
    private readonly answers: Record<string, Answer>,
    private readonly fails = false,
  ) {}

  windowSources(postalCodes: readonly string[]): Promise<readonly PostalCodeWindowSourceView[]> {
    this.asked.push(postalCodes);
    if (this.fails) {
      return Promise.reject(new Error('hors ligne'));
    }
    return Promise.resolve(
      postalCodes.map((postalCode) => {
        const source = this.answers[postalCode] ?? 'commercial';
        return { postalCode, zoneId: source === 'generated' ? 'zone_1' : null, source };
      }),
    );
  }
}

async function settle(
  answers: Record<string, Answer>,
  deliveries: readonly DeliveryAddressView[],
  fails = false,
): Promise<{ ids: ReadonlySet<string>; zones: FakeZones }> {
  const zones = new FakeZones(answers, fails);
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

const GENERATED: Answer = 'generated';

describe('ReplacedWindowsAddresses — les adresses en zone générée', () => {
  it('ne retient que les adresses dont le code postal tombe dans une zone générée', async () => {
    const { ids } = await settle({ '73150': GENERATED }, [
      address('a', '73150'),
      address('b', '92100'),
    ]);

    expect([...ids]).toEqual(['a']);
  });

  it('lit tous les codes postaux en un appel, chacun une fois', async () => {
    const { zones } = await settle({}, [
      address('a', '73150'),
      address('b', '73150'),
      address('c', '73000'),
    ]);

    expect(zones.asked).toEqual([['73150', '73000']]);
  });

  it('sans adresse, aucun appel', async () => {
    const { zones } = await settle({}, []);

    expect(zones.asked).toEqual([]);
  });

  it('une lecture en échec laisse l’adresse telle quelle', async () => {
    const { ids } = await settle({ '73150': GENERATED }, [address('a', '73150')], true);

    expect(ids.size).toBe(0);
  });
});
