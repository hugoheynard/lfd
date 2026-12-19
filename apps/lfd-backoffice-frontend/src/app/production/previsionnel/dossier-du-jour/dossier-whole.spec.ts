import { TestBed } from '@angular/core/testing';
import type {
  ProductionPrintOptionsView,
  ProvisionalPrintPayload,
} from '@lfd/backoffice-contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { DossierPrintService } from '../../dossier-print.service';
import { DossierWhole } from './dossier-whole';

/** Le dossier entier : figé après l'arrêt, provisoire de TOUT avant. */

const FROZEN = new Blob(['figé']);
const PROVISIONAL = new Blob(['provisoire']);

interface Calls {
  readonly frozen: unknown[];
  readonly drawn: ProvisionalPrintPayload[];
}

function setup(options: Partial<ProductionPrintOptionsView>): {
  whole: DossierWhole;
  calls: Calls;
} {
  const calls: Calls = { frozen: [], drawn: [] };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: DossierPrintService,
        useValue: {
          printOptions: async () => ({ arrested: false, functionSheets: [], ...options }),
          frozenPdf: async (_date: string, selection?: unknown) => {
            calls.frozen.push(selection);
            return FROZEN;
          },
          drawProvisional: async (_date: string, payload: ProvisionalPrintPayload) => {
            calls.drawn.push(payload);
            return 'p-1';
          },
          provisionalPdf: async () => PROVISIONAL,
        },
      },
    ],
  });
  return { whole: TestBed.inject(DossierWhole), calls };
}

describe('DossierWhole', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('rend le dossier figé archivé, sans sélection, une fois le plan arrêté', async () => {
    const { whole, calls } = setup({ arrested: true });

    expect(await whole.pdf('2026-11-29')).toBe(FROZEN);
    expect(calls.frozen).toEqual([undefined]);
    expect(calls.drawn).toHaveLength(0);
  });

  it('tire avant l’arrêt une impression provisoire de tout, sans les fiches de fonction absentes', async () => {
    const { whole, calls } = setup({ arrested: false, functionSheets: [] });

    expect(await whole.pdf('2026-11-29')).toBe(PROVISIONAL);
    expect(calls.drawn).toEqual([
      {
        parts: [
          'cover',
          'recap',
          'calendar',
          'orders',
          'pickupTable',
          'deliveryNotes',
          'resupplies',
          'crates',
        ],
        groups: 'all',
        orders: { kind: 'all' },
      },
    ]);
  });

  it('garde les fiches de fonction quand la journée en a', async () => {
    const { whole, calls } = setup({
      arrested: false,
      functionSheets: [{ sheetId: 'f-1', fileName: 'fiche.pdf', eventName: 'Mariage' }],
    });

    await whole.pdf('2026-11-29');
    expect(calls.drawn[0]?.parts).toContain('functionSheets');
  });

  it('suit les parties de la maison : sans les pages par tranche horaire retirées au réglage', async () => {
    const { whole, calls } = setup({ arrested: false, defaultParts: ['cover', 'recap', 'orders'] });

    await whole.pdf('2026-11-29');
    expect(calls.drawn[0]?.parts).toEqual(['cover', 'recap', 'orders']);
  });
});
