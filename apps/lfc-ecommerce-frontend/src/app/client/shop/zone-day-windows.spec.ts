import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { DeliveryAddressView, DeliveryDayWindowsView, DeliverySpecs } from '@lfd/contracts';
import { instantToLocal } from '@lfd/contracts';
import { type Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { formatWindow } from '../format-hour';
import { DeliveryDayWindowsGateway } from './delivery-day-windows.gateway';
import {
  bookLineWindow,
  followZoneDayWindows,
  generatedAddressIds,
  generatedGrid,
  proposedDeadlines,
  proposedSlots,
  type ZoneDayWindows,
} from './zone-day-windows';

/** Le jour lu — relatif à maintenant, jamais un jour du calendrier. */
const DAY = instantToLocal(new Date()).day;

const GRID: DeliveryDayWindowsView = {
  zoneId: 'z1',
  source: 'generated',
  slots: [{ start: '06:00', end: '07:00' }],
  deadlines: ['06:00', '07:00'],
};

const COMMERCIAL: DeliveryDayWindowsView = { zoneId: 'z2', source: 'commercial' };

const SPECS: DeliverySpecs = {
  note: '',
  slotList: { mode: 'everyday', slots: [{ start: '09:00', end: '11:00' }] },
  windowMode: 'deadline',
  deadlines: { mode: 'everyday', times: ['11:00'] },
  deliveryContact: null,
  gps: null,
  signatureRequired: null,
};

function address(id: string, codePostal: string): DeliveryAddressView {
  return {
    id,
    label: 'Chalet',
    ligne1: '12 chemin des Barmettes',
    ligne2: '',
    codePostal,
    ville: "Val d'Isère",
    pays: 'France',
    isDefault: false,
    procedureStepCount: 0,
    depositAllowed: false,
    specs: SPECS,
  };
}

/** Une zone générée en 73150, commerciale ailleurs ; la trace des questions. */
class ZonesByPostalCode {
  readonly asked: string[] = [];

  read(postalCode: string, day: string): Observable<DeliveryDayWindowsView> {
    this.asked.push(`${postalCode}@${day}`);
    return of(postalCode === '73150' ? GRID : COMMERCIAL);
  }
}

function follow(codes: () => readonly string[], day: () => string = () => DAY) {
  const gateway = new ZonesByPostalCode();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: DeliveryDayWindowsGateway, useValue: gateway }],
  });
  const zones = runInInjectionContext(TestBed.inject(Injector), () =>
    followZoneDayWindows(codes, day),
  );
  TestBed.tick();
  return { gateway, zones };
}

describe('followZoneDayWindows', () => {
  it('lit chaque code postal distinct une seule fois, rogné', () => {
    const { gateway, zones } = follow(() => ['73150', ' 73150 ', '73320', '']);

    expect(gateway.asked).toEqual([`73150@${DAY}`, `73320@${DAY}`]);
    expect(zones.answer(' 73150', DAY)).toEqual(GRID);
    expect(zones.answer('73320', DAY)).toEqual(COMMERCIAL);
  });

  it('ne connaît rien d’une question qu’il n’a pas posée', () => {
    const { zones } = follow(() => ['73150']);

    expect(zones.answer('73320', DAY)).toBeNull();
  });

  it('relit quand les codes changent', () => {
    const codes = signal<readonly string[]>([]);
    const { gateway, zones } = follow(() => codes());
    expect(gateway.asked).toEqual([]);

    codes.set(['73150']);
    TestBed.tick();

    expect(gateway.asked).toEqual([`73150@${DAY}`]);
    expect(zones.answer('73150', DAY)).toEqual(GRID);
  });
});

describe('les heures proposées', () => {
  const chalet = address('a', '73150');

  it('en zone générée, la grille de la zone remplace celles de l’adresse', () => {
    const grid = generatedGrid(GRID);
    expect(proposedDeadlines(grid, chalet, 'mon')).toEqual(['06:00', '07:00']);
    expect(proposedSlots(grid, chalet, 'mon')).toEqual([{ start: '06:00', end: '07:00' }]);
  });

  it('hors zone générée, ou sans réponse, l’adresse garde les siennes', () => {
    for (const view of [COMMERCIAL, null]) {
      const grid = generatedGrid(view);
      expect(grid).toBeNull();
      expect(proposedDeadlines(grid, chalet, 'mon')).toEqual(['11:00']);
      expect(proposedSlots(grid, chalet, 'mon')).toEqual([{ start: '09:00', end: '11:00' }]);
    }
  });

  it('sans adresse ni grille, rien n’est proposé', () => {
    expect(proposedDeadlines(null, null, 'mon')).toEqual([]);
    expect(proposedSlots(null, null, 'mon')).toEqual([]);
  });
});

describe('generatedAddressIds', () => {
  it('ne retient que les adresses dont la zone génère, ce jour-là', () => {
    const answers: ZoneDayWindows = {
      answer: (code, day) => (day === DAY ? (code === '73150' ? GRID : COMMERCIAL) : null),
    };
    const book = [address('a', '73150'), address('b', '73320'), address('c', '73150')];

    expect([...generatedAddressIds(book, DAY, answers)]).toEqual(['a', 'c']);
    expect(generatedAddressIds(book, 'un autre jour', answers).size).toBe(0);
  });
});

describe('bookLineWindow', () => {
  it('dit la fenêtre « tous les jours » du carnet par le gabarit', () => {
    expect(bookLineWindow(address('a', '73320'), false, 'Livré {window}', 'avant')).toBe(
      `Livré ${formatWindow('09:00', '11:00', 'avant')}`,
    );
  });

  it('se tait quand la zone remplace les fenêtres du commercial', () => {
    expect(bookLineWindow(address('a', '73150'), true, 'Livré {window}', 'avant')).toBe('');
  });

  it('se tait quand le carnet ne déclare pas de créneau tous les jours', () => {
    const perDay: DeliveryAddressView = {
      ...address('a', '73320'),
      specs: {
        ...SPECS,
        slotList: {
          mode: 'perDay',
          byDay: {
            mon: [{ start: '09:00', end: '11:00' }],
            tue: null,
            wed: null,
            thu: null,
            fri: null,
            sat: null,
            sun: null,
          },
        },
      },
    };
    expect(bookLineWindow(perDay, false, 'Livré {window}', 'avant')).toBe('');
  });
});
