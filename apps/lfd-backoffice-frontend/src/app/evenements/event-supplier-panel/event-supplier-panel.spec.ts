import { TestBed } from '@angular/core/testing';
import type {
  CreateEventSupplierPayload,
  EventSupplierView,
  ReviseEventSupplierPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { EventSuppliersService } from '../event-suppliers.service';
import { EventSupplierPanel, type EventSupplierPanelData } from './event-supplier-panel';

const LFC: EventSupplierView = {
  id: 'lfc',
  name: 'LFC',
  kind: 'workshop',
  account: { companyId: 'house', companyName: 'Maison', buyerUserId: 'u1', buyerName: 'Ana Roy' },
  archivedAt: null,
};

let created: { payload: CreateEventSupplierPayload; key: string }[];
let revised: ReviseEventSupplierPayload[];
let closed: unknown[];
let failSave: Error | null;

beforeEach(() => {
  created = [];
  revised = [];
  closed = [];
  failSave = null;
});

async function render(data: EventSupplierPanelData) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close: (result?: unknown) => closed.push(result) } },
      {
        provide: EventSuppliersService,
        useValue: {
          create: async (payload: CreateEventSupplierPayload, key: string) => {
            created.push({ payload, key });
            if (failSave !== null) throw failSave;
            return { id: 'new' };
          },
          revise: async (_id: string, payload: ReviseEventSupplierPayload) => {
            revised.push(payload);
          },
        } satisfies Pick<EventSuppliersService, 'create' | 'revise'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventSupplierPanel);
  fixture.componentRef.setInput('data', data);
  const root = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  return {
    root,
    settle,
    click: async (selector: string): Promise<void> => {
      const target = root.querySelector<HTMLElement>(selector);
      if (target === null) throw new Error(`absent : ${selector}`);
      target.click();
      await settle();
    },
    name: async (value: string): Promise<void> => {
      const field = root.querySelector<HTMLInputElement>('[data-supplier-name] input');
      if (field === null) throw new Error('champ absent');
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle();
    },
    submit: () => root.querySelector<HTMLButtonElement>('[data-supplier-submit]'),
  };
}

describe('EventSupplierPanel', () => {
  it('crée l’atelier sans parler de compte', async () => {
    const view = await render({ supplier: null, hasWorkshop: false });
    expect(view.root.textContent).not.toMatch(/compte/iu);
    await view.name('LFC');
    await view.click('[data-supplier-submit]');
    expect(created[0]?.payload).toEqual({ name: 'LFC', kind: 'workshop', account: null });
    expect(closed).toEqual([true]);
  });

  it('un atelier existe déjà : propose une autre entité', async () => {
    const view = await render({ supplier: null, hasWorkshop: true });
    await view.name('Cuisine');
    await view.click('[data-supplier-submit]');
    expect(created[0]?.payload).toEqual({ name: 'Cuisine', kind: 'external', account: null });
  });

  it('renommer renvoie le compte déjà enregistré, que l’écran ne montre plus', async () => {
    const view = await render({ supplier: LFC, hasWorkshop: true });
    expect(view.submit()?.disabled).toBe(true);
    expect(view.root.querySelector('[data-supplier-kind]')).toBeNull();
    expect(view.root.textContent).not.toContain('Maison');
    await view.name('La Folie Coffee');
    await view.click('[data-supplier-submit]');
    expect(revised).toEqual([
      { name: 'La Folie Coffee', account: { companyId: 'house', buyerUserId: 'u1' } },
    ]);
  });

  it('un refus s’affiche, la saisie reste et le même envoi garde sa clé', async () => {
    const view = await render({ supplier: null, hasWorkshop: true });
    await view.name('Cuisine');
    failSave = new Error('nom pris');
    await view.click('[data-supplier-submit]');
    expect(view.root.querySelector('[data-refusal]')).not.toBeNull();
    await view.click('[data-supplier-submit]');
    expect(created[1]?.key).toBe(created[0]?.key);
    expect(closed).toEqual([]);
  });
});
