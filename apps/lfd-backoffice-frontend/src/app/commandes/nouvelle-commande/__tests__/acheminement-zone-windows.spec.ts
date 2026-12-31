import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type {
  DeliveryAddressView,
  DeliveryAvailabilityView,
  DeliveryDayWindowsView,
  DeliveryZoneView,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  AcheminementCommande,
  type FulfillmentChoice,
} from '../acheminement-commande/acheminement-commande';
import { DraftStore } from '../draft.store';
import { ZONE_DAY_WINDOWS, type ZoneDayWindowsReader } from '../zone-day-windows.reader';

/** Une adresse de station, avec le créneau du commercial que la zone remplace. */
const STATION: DeliveryAddressView = {
  id: 'addr_station',
  label: 'Funiculaire',
  ligne1: 'Funiculaire Daille',
  ligne2: '',
  codePostal: '73150',
  ville: "Val d'Isère",
  pays: 'France',
  isDefault: true,
  procedureStepCount: 0,
  depositAllowed: false,
  specs: {
    note: '',
    slotList: { mode: 'everyday', slots: [{ start: '07:25', end: '07:30' }] },
    deliveryContact: null,
    gps: null,
    signatureRequired: false,
  },
};

const ZONE_73: DeliveryZoneView = {
  id: 'zone_73',
  label: "Secteur Val d'Isère",
  postalPrefixes: ['73150'],
  fee: { mode: 'amount', cents: 500 },
};

const SLOT_MODE: DeliveryAvailabilityView = {
  openToB2b: true,
  openToB2c: true,
  windowMode: 'slot',
  updatedAt: null,
  updatedBy: null,
};

const GENERATED: DeliveryDayWindowsView = {
  zoneId: 'zone_73',
  source: 'generated',
  slots: [
    { start: '06:00', end: '07:00' },
    { start: '07:00', end: '08:00' },
  ],
  deadlines: ['07:00', '08:00'],
};

interface Mounted {
  readonly fixture: ComponentFixture<AcheminementCommande>;
  readonly draft: DraftStore;
  readonly asked: { postalCode: string; day: string }[];
  readonly choice: () => FulfillmentChoice;
}

/** Monte l'acheminement en coursier, la zone répondant `answer`. */
async function courier(
  answer: DeliveryDayWindowsView | 'failure',
  settings: DeliveryAvailabilityView = SLOT_MODE,
  address: DeliveryAddressView | null = STATION,
): Promise<Mounted> {
  const asked: { postalCode: string; day: string }[] = [];
  const reader: ZoneDayWindowsReader = (postalCode, day) => {
    asked.push({ postalCode, day });
    return answer === 'failure'
      ? Promise.reject(new Error('zone injoignable'))
      : Promise.resolve(answer);
  };
  TestBed.configureTestingModule({ providers: [{ provide: ZONE_DAY_WINDOWS, useValue: reader }] });
  const fixture = TestBed.createComponent(AcheminementCommande);
  const draft = new DraftStore();
  fixture.componentRef.setInput('draft', draft);
  fixture.componentRef.setInput('pickups', []);
  fixture.componentRef.setInput('addresses', address === null ? [] : [address]);
  fixture.componentRef.setInput('zones', [ZONE_73]);
  fixture.componentRef.setInput('deliveryAvailability', settings);
  // Sans carnet : l'adresse libre d'un particulier.
  fixture.componentRef.setInput('audience', address === null ? 'b2c' : 'b2b');
  if (address === null) {
    fixture.componentRef.setInput('timingChoice', true);
    draft.address.set({ ligne1: '238 avenue', ligne2: '', codePostal: '73150', ville: 'Val' });
  }
  let last: FulfillmentChoice | null = null;
  fixture.componentInstance.choiceChange.subscribe((choice) => (last = choice));
  fixture.detectChanges();
  fixture.componentInstance['onMethod']('delivery');
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return {
    fixture,
    draft,
    asked,
    choice: () => {
      if (last === null) {
        throw new Error('aucun choix émis');
      }
      return last;
    },
  };
}

describe('AcheminementCommande — fenêtres générées par la zone', () => {
  /**
   * Régression : chez le commercial, l'écran proposait le créneau du carnet
   * (07:25–07:30) d'une adresse en zone générée, et la passation le refusait.
   */
  it('🔴 propose les créneaux de la zone, pas celui du carnet', async () => {
    const { fixture, asked, draft } = await courier(GENERATED);

    expect(asked).toEqual([{ postalCode: '73150', day: draft.requestedDate() }]);
    expect(fixture.componentInstance['slots'].bookSlotOptions().map((o) => o.value)).toEqual([
      '06:00-07:00',
      '07:00-08:00',
    ]);
  });

  it('🔴 un créneau du carnet repris d’un brouillon ne part pas', async () => {
    const { fixture, draft, choice } = await courier(GENERATED);
    draft.window.set({ start: '07:25', end: '07:30' });
    fixture.detectChanges();

    expect(choice().window).toBeNull();
    expect(choice().issue).toContain('parmi ceux de la zone');
  });

  it('envoie le créneau de la zone choisi', async () => {
    const { fixture, choice } = await courier(GENERATED);
    fixture.componentInstance['slots'].onBookSlot('07:00-08:00');
    fixture.detectChanges();

    expect(choice().window).toEqual({ start: '07:00', end: '08:00' });
    expect(choice().issue).toBeNull();
  });

  it('une zone sans créneau ce jour-là ne laisse rien taper', async () => {
    const { fixture, choice } = await courier({ ...GENERATED, slots: [], deadlines: [] });
    const root: HTMLElement = fixture.nativeElement;

    expect(root.querySelector('[data-zone-no-slot]')).not.toBeNull();
    expect(root.querySelector('[data-slot-start]')).toBeNull();
    expect(choice().issue).toContain('aucun créneau');
  });

  it('en échéance, ne propose que celles de la zone, sans « une autre heure »', async () => {
    const { fixture, draft, choice } = await courier(GENERATED, {
      ...SLOT_MODE,
      windowMode: 'deadline',
    });

    expect(fixture.componentInstance['deadline'].deadlineOptions().map((o) => o.value)).toEqual([
      '07:00',
      '08:00',
    ]);
    draft.window.set({ start: null, end: '09:15' });
    fixture.detectChanges();
    expect(choice().window).toBeNull();
    expect(choice().issue).toContain('parmi celles de la zone');
  });

  it('une zone du commercial garde le créneau du carnet', async () => {
    const { fixture } = await courier({ zoneId: 'zone_73', source: 'commercial' });

    expect(fixture.componentInstance['slots'].bookSlotOptions().map((o) => o.value)).toEqual([
      '07:25-07:30',
    ]);
  });

  it('une lecture en échec se lit comme une zone du commercial', async () => {
    const { fixture } = await courier('failure');

    expect(fixture.componentInstance['slots'].bookSlotOptions().map((o) => o.value)).toEqual([
      '07:25-07:30',
    ]);
  });
});

describe('AcheminementCommande — adresse livrée à heure précise', () => {
  const exactAt = (times: string[]): DeliveryAddressView => ({
    ...STATION,
    specs: {
      ...STATION.specs,
      windowMode: 'exact',
      ...(times.length === 0 ? {} : { deadlines: { mode: 'everyday', times } }),
    },
  });

  it('propose ses heures, même en zone générée, et envoie une fenêtre sans largeur', async () => {
    const { fixture, choice } = await courier(GENERATED, SLOT_MODE, exactAt(['07:00']));

    expect(fixture.componentInstance['slots'].bookSlotOptions()).toEqual([
      { value: '07:00-07:00', label: 'à 7 h 00 précises' },
    ]);
    expect(choice().issue).toContain('heure précise');
    fixture.componentInstance['slots'].onBookSlot('07:00-07:00');
    fixture.detectChanges();
    expect(choice().window).toEqual({ start: '07:00', end: '07:00' });
    expect(choice().issue).toBeNull();
  });

  it('sans heure ce jour-là, ne laisse rien taper', async () => {
    const { fixture, choice } = await courier(GENERATED, SLOT_MODE, exactAt([]));
    const root: HTMLElement = fixture.nativeElement;

    expect(root.querySelector('[data-exact-none]')).not.toBeNull();
    expect(root.querySelector('[data-slot-start]')).toBeNull();
    expect(choice().issue).toContain('aucune heure ce jour-là');
  });
});

describe('AcheminementCommande — l’adresse libre d’un particulier (Hugo, 2026-12-29)', () => {
  const free = () => courier(GENERATED, { ...SLOT_MODE, windowMode: 'deadline' }, null);

  it('en échéance, propose celles de la zone et une autre heure', async () => {
    const { fixture, choice } = await free();
    const { componentInstance: screen } = fixture;

    expect(screen['deadline'].deadlineOptions().at(-1)?.label).toBe('Une autre heure…');
    screen['deadline'].onTypedDeadline('18:30');
    fixture.detectChanges();
    expect(choice().window).toEqual({ start: null, end: '18:30' });
    expect(choice().issue).toBeNull();
  });

  it('à heure fixe, envoie une fenêtre sans largeur', async () => {
    const { fixture, choice } = await free();
    fixture.componentInstance['courierWindow'].onTiming('exact');
    fixture.detectChanges();
    expect(choice().issue).toContain('Heure fixe');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-exact-time]'),
    ).not.toBeNull();

    fixture.componentInstance['slots'].onTypedExact('18:30');
    fixture.detectChanges();
    expect(choice().window).toEqual({ start: '18:30', end: '18:30' });
    expect(choice().issue).toBeNull();
  });

  it('en créneau, se tape librement, hors de la grille de la zone', async () => {
    const { fixture, choice } = await free();
    fixture.componentInstance['courierWindow'].onTiming('slot');
    fixture.componentInstance['slots'].onTypedSlot('start', '18:00');
    fixture.componentInstance['slots'].onTypedSlot('end', '18:30');
    fixture.detectChanges();

    expect(choice().window).toEqual({ start: '18:00', end: '18:30' });
  });

  it('une adresse de société ne propose pas le choix : son mode est à l’adresse', async () => {
    const { fixture } = await courier(GENERATED);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-timing]')).toBeNull();
  });
});
