import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type {
  EventLineView,
  EventOrderView,
  EventPurchaseOrderView,
  IssueEventPurchaseOrderPayload,
} from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { EventsService } from '../events.service';
import { EventPurchaseOrdersCard } from './event-purchase-orders-card';

function line(id: string, supplier: string | null, incomplete = false): EventLineView {
  return {
    id,
    section: null,
    label: `Produit ${id}`,
    sku: null,
    saleUnit: null,
    quantity: 4,
    unit: 'pièce',
    note: null,
    incomplete,
    supplierId: supplier,
    supplierName: supplier,
  };
}

const ISSUED: EventPurchaseOrderView = {
  id: 'bon_1',
  number: 'BC-2026-0001',
  version: 1,
  supplierId: 'LFC',
  supplierName: 'LFC',
  status: 'issued',
  lineCount: 1,
  issuedAt: '2026-12-28T13:05:00.000Z',
  changes: [],
  pendingChanges: [],
};
const LATE: EventPurchaseOrderView = {
  ...ISSUED,
  pendingChanges: [{ kind: 'changed', label: 'Mini pizzas', from: '4', to: '80' }],
};
const ORDER: EventOrderView = {
  id: 'ord_1',
  name: 'Buffet',
  day: '2026-12-31',
  time: '17:30',
  fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
  lines: [line('a', 'LFC'), line('b', 'Cuisine'), line('c', 'Traiteur')],
  linesRevision: 4,
  purchaseOrders: [],
  supplyOrder: null,
};

let sent: { payload: IssueEventPurchaseOrderPayload; key: string }[];
let cancelled: string[];
let files: string[];
/** Les fournisseurs que l'API refuse. */
let refused: ReadonlySet<string>;

beforeEach(() => {
  sent = [];
  cancelled = [];
  files = [];
  refused = new Set();
  // jsdom n'a pas d'URL d'objet, et ne navigue que vers une ancre.
  URL.createObjectURL = () => '#bon';
});

async function render(
  options: {
    order?: Partial<EventOrderView>;
    after?: Partial<EventOrderView>;
    canWrite?: boolean;
    organized?: boolean;
    unsaved?: boolean;
    workshops?: readonly string[];
  } = {},
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: () => true } },
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      {
        provide: EventsService,
        useValue: {
          issuePurchaseOrder: async (
            _eventId: string,
            _orderId: string,
            payload: IssueEventPurchaseOrderPayload,
            key: string,
          ) => {
            sent.push({ payload, key });
            if (refused.has(payload.supplierId)) {
              throw { status: 409, error: { message: 'Les produits ont changé.' } };
            }
            return { id: 'bon' };
          },
          cancelPurchaseOrder: async (_eventId: string, id: string) => {
            cancelled.push(id);
          },
          purchaseOrderFile: async (_eventId: string, id: string) => {
            files.push(id);
            return new Blob(['%PDF']);
          },
        } satisfies Pick<
          EventsService,
          'issuePurchaseOrder' | 'cancelPurchaseOrder' | 'purchaseOrderFile'
        >,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventPurchaseOrdersCard);
  let refreshed = 0;
  fixture.componentRef.setInput('eventId', 'evt_1');
  fixture.componentRef.setInput('order', { ...ORDER, ...options.order });
  fixture.componentRef.setInput('organized', options.organized ?? true);
  fixture.componentRef.setInput('canWrite', options.canWrite ?? true);
  fixture.componentRef.setInput('unsaved', options.unsaved ?? false);
  fixture.componentRef.setInput('workshops', new Set(options.workshops ?? []));
  fixture.componentRef.setInput('refresh', async () => {
    refreshed += 1;
    fixture.componentRef.setInput('order', { ...ORDER, ...options.order, ...options.after });
  });
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const all = (selector: string) => [...root.querySelectorAll<HTMLButtonElement>(selector)];
  return {
    fixture,
    root,
    all,
    settle,
    refreshed: () => refreshed,
    click: async (selector: string, index = 0): Promise<void> => {
      const button = all(selector)[index];
      if (button === undefined) throw new Error(`absent : ${selector}`);
      button.click();
      await settle();
    },
  };
}

describe('EventPurchaseOrdersCard', () => {
  it('émet sous la révision lue, relit, et garde le clavier sur le fournisseur', async () => {
    const view = await render({ after: { purchaseOrders: [ISSUED] } });
    await view.click('[data-bon-issue]');
    expect(sent[0]?.payload).toEqual({ supplierId: 'LFC', expectedLinesRevision: 4 });
    expect(view.refreshed()).toBe(1);
    expect(view.all('[data-bon-issue]')).toHaveLength(2);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Bon de commande de LFC');
  });

  it('un refus s’affiche tel quel, et le réessai porte la même clé', async () => {
    refused = new Set(['LFC']);
    const view = await render();
    await view.click('[data-bon-issue]');
    expect(view.root.querySelector('[data-bon-refusal]')?.textContent).toContain(
      'Les produits ont changé.',
    );
    await view.click('[data-bon-issue]');
    expect(sent[1]?.key).toBe(sent[0]?.key);
  });

  it('une émission d’après une annulation porte une clé neuve, à révision égale', async () => {
    const view = await render({
      after: { purchaseOrders: [{ ...ISSUED, status: 'cancelled' }] },
    });
    await view.click('[data-bon-issue]');
    expect(view.all('[data-bon-issue]')[0]?.textContent).toContain('Émettre la version 2');
    await view.click('[data-bon-issue]');
    expect(sent[1]?.payload).toEqual(sent[0]?.payload);
    expect(sent[1]?.key).not.toBe(sent[0]?.key);
  });

  it('montre les écarts avant d’émettre la version suivante', async () => {
    const view = await render({ order: { purchaseOrders: [LATE] } });
    expect(view.root.querySelector('[data-pending-changes]')?.textContent).toContain('4 → 80');
    expect(view.all('[data-bon-issue]')[0]?.textContent).toContain('Émettre la version 2');
  });

  it('« tous les bons » : chacun sa clé ; un refus au milieu dit lesquels sont partis', async () => {
    refused = new Set(['Cuisine']);
    const view = await render();
    await view.click('[data-bon-issue-all]');
    expect(sent.map(({ payload }) => payload.supplierId)).toEqual(['LFC', 'Cuisine']);
    expect(new Set(sent.map(({ key }) => key)).size).toBe(2);
    const refusal = view.root.querySelector('[data-bon-refusal]')?.textContent;
    expect(refusal).toContain('Bons émis : LFC.');
    expect(refusal).toContain('Arrêt sur Cuisine : Les produits ont changé.');
    expect(refusal).toContain('Pas encore émis : Traiteur.');
    expect(view.refreshed()).toBe(1);
  });

  it('des changements non enregistrés retiennent l’émission, et le disent', async () => {
    const view = await render({ unsaved: true });
    expect(view.root.querySelector('[data-save-first]')).not.toBeNull();
    expect(view.all('[data-bon-issue]').every(({ disabled }) => disabled)).toBe(true);
    expect(view.all('[data-bon-issue-all]')[0]?.disabled).toBe(true);
  });

  it('sans heure de remise, rien ne part, et le chemin pour la saisir est là', async () => {
    const view = await render({ order: { time: null } });
    expect(view.root.querySelector('[data-hold="time"] a')?.getAttribute('href')).toBe(
      '/evenements/evt_1?onglet=commandes',
    );
    expect(view.all('[data-bon-issue]').every(({ disabled }) => disabled)).toBe(true);
    expect(view.all('[data-bon-issue-all]')).toHaveLength(0);
  });

  it('sans organisateur, rien ne part, et le chemin mène à l’étape 1', async () => {
    const view = await render({ organized: false });
    expect(view.root.querySelector('[data-hold="organizer"] a')?.getAttribute('href')).toBe(
      '/evenements/evt_1?onglet=evenement',
    );
    expect(view.all('[data-bon-issue]').every(({ disabled }) => disabled)).toBe(true);
    expect(view.all('[data-bon-issue-all]')).toHaveLength(0);
  });

  it('adresse effacée : rien ne part avant d’en saisir une autre', async () => {
    const view = await render({ order: { fulfillment: { method: 'delivery', address: null } } });
    expect(view.root.querySelector('[data-hold="address"] a')?.getAttribute('href')).toBe(
      '/evenements/evt_1?onglet=commandes',
    );
    expect(view.all('[data-bon-issue]').every(({ disabled }) => disabled)).toBe(true);
  });

  it('une ligne à compléter ne retient que son fournisseur', async () => {
    const view = await render({ order: { lines: [line('a', 'LFC', true), line('b', 'Cuisine')] } });
    expect(view.root.querySelector('[data-bon-blocker]')?.textContent).toContain(
      'ligne 1 (Produit a)',
    );
    expect(view.all('[data-bon-issue]').map(({ disabled }) => disabled)).toEqual([true, false]);
  });

  it('annule après confirmation, même avec une saisie en cours', async () => {
    const view = await render({ order: { purchaseOrders: [ISSUED] }, unsaved: true });
    const confirm = view.fixture.debugElement.query(By.directive(FoldInlineConfirmComponent))
      .componentInstance as FoldInlineConfirmComponent;
    expect(confirm.message()).toContain('l’application n’envoie rien');
    confirm.confirmed.emit('');
    await view.settle();
    expect(cancelled).toEqual(['bon_1']);
    expect(view.refreshed()).toBe(1);
  });

  it('seul l’atelier se commande, depuis son bon en vigueur', async () => {
    const cuisine = { ...ISSUED, id: 'bon_2', supplierId: 'Cuisine', supplierName: 'Cuisine' };
    const view = await render({
      order: { purchaseOrders: [ISSUED, cuisine] },
      workshops: ['LFC'],
    });
    const links = [...view.root.querySelectorAll('[data-supply-place]')];
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Commander à l’atelier, bon de LFC',
    ]);
  });

  it('annuler un bon dont la commande est en cours prévient qu’elle continue', async () => {
    const supplyOrder = {
      orderId: 'o1',
      orderNumber: 'ORD-0042',
      state: 'open',
      day: '2026-12-31',
      purchaseOrderId: 'bon_1',
      purchaseOrderVersion: 1,
    } as const;
    const view = await render({ order: { purchaseOrders: [ISSUED], supplyOrder } });
    const confirm = view.fixture.debugElement.query(By.directive(FoldInlineConfirmComponent))
      .componentInstance as FoldInlineConfirmComponent;
    expect(confirm.message()).toContain('La commande ORD-0042, elle, continue');
  });

  it('en lecture seule : tout se lit et se télécharge, rien ne s’émet ni ne s’annule', async () => {
    const second = { ...LATE, id: 'bon_2', version: 2 };
    const view = await render({
      order: { time: null, purchaseOrders: [second, { ...ISSUED, status: 'replaced' }] },
      canWrite: false,
    });
    expect(view.all('[data-bon-issue], [data-bon-issue-all], [data-bon-cancel]')).toHaveLength(0);
    expect(view.root.querySelector('[data-hold], [data-save-first]')).toBeNull();
    await view.click('[data-bon-history] button');
    await view.click('[data-bon-download]');
    await view.click('[data-version-download]', 1);
    expect(files).toEqual(['bon_2', 'bon_1']);
  });

  it('rien n’est confié : le dit', async () => {
    const view = await render({ order: { lines: [line('a', null)] } });
    expect(view.root.querySelector('[data-no-bon]')).not.toBeNull();
    expect(view.root.querySelector('[data-unassigned]')?.textContent).toContain('Ligne 1');
  });
});
