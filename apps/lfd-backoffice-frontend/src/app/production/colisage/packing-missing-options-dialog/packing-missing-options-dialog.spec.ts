import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { PackingShortfallBody } from '@lfd/backoffice-contracts';
import type { PackingLine, PackingSheet } from '@lfd/contracts';
import { FoldPanelHostService, FoldPanelRef } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { PackingService } from '../../packing.service';
import { PackingDayReader } from '../packing-day.reader';
import {
  PackingPiecesDialog,
  type MissingOptionsBySku,
  type PackingPiecesDialogData,
} from '../packing-pieces-dialog/packing-pieces-dialog';
import { PackingShortfallGesture } from '../packing-shortfall-gesture';
import {
  PackingMissingOptionsDialog,
  type PackingMissingOptionsDialogData,
} from './packing-missing-options-dialog';

/**
 * Les options de ce qui manque, demandées au coliseur : seulement quand elles
 * ne se devinent pas, corrigées avant l'envoi, sur les deux chemins du manque
 * (« Manque des produits » et « Problème »).
 */

const sliced = (quantity: number) => ({
  groupName: 'Tranchage',
  choiceLabel: 'tranché',
  quantity,
});

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let tick = 0; tick < 3; tick += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
}

function type(el: HTMLElement, selector: string, value: string): void {
  const input = el.querySelector<HTMLInputElement>(`${selector} input`);
  expect(input).not.toBeNull();
  if (input) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
}

const REF = { provide: FoldPanelRef, useValue: new FoldPanelRef(1, () => undefined) };

describe('le dialogue des options manquantes', () => {
  it('propose la règle d’office, et envoie la correction', async () => {
    TestBed.configureTestingModule({ providers: [REF] });
    const sent: PackingShortfallBody[] = [];
    const fixture = TestBed.createComponent(PackingMissingOptionsDialog);
    const data: PackingMissingOptionsDialogData = {
      lines: [
        {
          sku: 'PAI',
          productName: 'Pain',
          saleUnit: 'piece',
          quantity: 4,
          packed: 3,
          options: [sliced(2)],
        },
      ],
      busy: signal(false),
      refusal: signal(null),
      submit: (body) => {
        sent.push(body);
        return Promise.resolve(true);
      },
    };
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector<HTMLInputElement>('[data-missing-option] input')?.value).toBe('1');

    type(el, '[data-missing-option="tranché"]', '0');
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-confirm-missing-options]')?.click();
    await settle(fixture);

    expect(sent).toEqual([{ missingOptions: [{ sku: 'PAI', options: [] }] }]);
  });
});

describe('« Problème » : les options des pièces absentes', () => {
  it('ne les demande qu’une fois des pièces absentes', async () => {
    TestBed.configureTestingModule({ providers: [REF] });
    const sent: (MissingOptionsBySku | undefined)[] = [];
    const fixture = TestBed.createComponent(PackingPiecesDialog);
    const data: PackingPiecesDialogData = {
      title: 'Problème',
      intro: '',
      confirmLabel: 'Prévenir',
      needsOne: false,
      lines: [
        {
          sku: 'PAI',
          productName: 'Pain',
          saleUnit: 'piece',
          max: 4,
          initial: 4,
          options: [sliced(2)],
        },
      ],
      busy: signal(false),
      refusal: signal(null),
      submit: (_quantities, missing) => {
        sent.push(missing);
        return Promise.resolve(true);
      },
    };
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-missing-options]')).toBeNull();

    type(el, '[data-sku="PAI"]', '3');
    await settle(fixture);
    expect(el.querySelector('[data-missing-options="PAI"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-confirm-pieces]')?.click();
    await settle(fixture);

    expect([...(sent[0] ?? new Map())]).toEqual([['PAI', [sliced(1)]]]);
  });
});

describe('« Manque des produits » : demander, ou envoyer tout de suite', () => {
  const bodies: PackingShortfallBody[] = [];
  const opened: unknown[] = [];

  beforeEach(() => {
    bodies.length = 0;
    opened.length = 0;
    TestBed.configureTestingModule({
      providers: [
        PackingShortfallGesture,
        {
          provide: PackingService,
          useValue: {
            reportShortfall: (_date: string, _order: string, body: PackingShortfallBody) => {
              bodies.push(body);
              return Promise.resolve();
            },
          },
        },
        {
          provide: PackingDayReader,
          useValue: { date: signal('2030-01-01'), rereadAfterWrite: () => Promise.resolve() },
        },
        {
          provide: FoldPanelHostService,
          useValue: { open: (component: unknown) => opened.push(component) },
        },
      ],
    });
  });

  function sheet(options: PackingLine['options']): PackingSheet {
    const line: PackingLine = {
      sku: 'PAI',
      productName: 'Pain',
      quantity: 4,
      saleUnit: 'piece',
      packed: false,
      initials: null,
      packedAt: null,
      awaitingProduction: false,
      allocated: 3,
      ...(options === undefined ? {} : { options }),
    };
    return {
      reference: 'CMD-001',
      orderId: 'o-1',
      containers: 0,
      customerLabel: 'Café du Port',
      clientele: 'pro',
      fulfillmentMethod: 'delivery',
      trackingLevel: 'detailed',
      allReadyAvailable: false,
      destination: 'Val-d’Isère',
      lines: [line],
      lineCount: 1,
      packedLines: 0,
      remainingLines: 1,
      pieces: 4,
      packedPieces: 0,
      canReportShortfall: true,
      shortfallReportedAt: null,
      deliveryNoteReprintNeeded: false,
      canDeclareReady: false,
      coldOutsideIsotherm: [],
      packedAt: null,
      packedBy: null,
      packedByName: null,
      containerMode: 'listed',
      containerList: [],
    };
  }

  it('sans option : part tout de suite', async () => {
    await TestBed.inject(PackingShortfallGesture).ask(sheet([]));
    expect(opened).toEqual([]);
    expect(bodies).toEqual([{}]);
  });

  it('avec une option à deviner : demande d’abord', async () => {
    await TestBed.inject(PackingShortfallGesture).ask(sheet([sliced(2)]));
    expect(opened).toEqual([PackingMissingOptionsDialog]);
    expect(bodies).toEqual([]);
  });
});
