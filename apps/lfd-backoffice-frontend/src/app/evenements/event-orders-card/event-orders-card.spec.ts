import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { EventOrderView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import type { EventOrderPanelData } from '../event-order-panel/event-order-panel';
import { EventsService } from '../events.service';
import { EventOrdersCard } from './event-orders-card';

const DAYS = ['2026-12-12', '2026-12-13'];
const COCKTAIL: EventOrderView = {
  id: 'ord_1',
  name: 'Cocktail',
  day: '2026-12-12',
  time: '18:30',
  fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
  lines: [],
  linesRevision: 0,
  purchaseOrders: [],
  supplyOrder: null,
};

async function render(
  options: {
    orders?: readonly EventOrderView[];
    companyId?: string | null;
    guest?: boolean;
    canWrite?: boolean;
    granted?: readonly StaffPermission[];
    saved?: boolean;
  } = {},
) {
  const opened: EventOrderPanelData[] = [];
  const archived: string[] = [];
  const granted = options.granted ?? ['b2b_counter:read'];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      {
        provide: EventsService,
        useValue: {
          archiveOrder: async (_eventId: string, orderId: string) => {
            archived.push(orderId);
          },
        } satisfies Pick<EventsService, 'archiveOrder'>,
      },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (_panel: unknown, config: { data: EventOrderPanelData }) => {
            opened.push(config.data);
            return { closed: Promise.resolve(options.saved === false ? undefined : true) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(EventOrdersCard);
  fixture.componentRef.setInput('eventId', 'evt_1');
  fixture.componentRef.setInput(
    'companyId',
    options.companyId === undefined ? 'cmp_1' : options.companyId,
  );
  fixture.componentRef.setInput('guest', options.guest ?? false);
  fixture.componentRef.setInput('days', DAYS);
  fixture.componentRef.setInput('orders', options.orders ?? [COCKTAIL]);
  fixture.componentRef.setInput('canWrite', options.canWrite ?? true);
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => {
    changed += 1;
  });
  fixture.detectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    root,
    opened,
    archived,
    changed: () => changed,
    click: async (selector: string): Promise<void> => {
      root.querySelector<HTMLElement>(selector)?.click();
      await fixture.whenStable();
    },
  };
}

describe('EventOrdersCard', () => {
  it('dit ce qu’on remet, quand et où', async () => {
    const { root } = await render({ orders: [COCKTAIL, { ...COCKTAIL, id: 'b', time: null }] });
    expect(root.textContent).toContain('samedi 12 décembre 2026');
    expect(root.textContent).toContain('18 h 30');
    expect(root.textContent).toContain('Retrait, Labo');
    expect(root.textContent).toContain('À préciser');
  });

  it('une adresse effacée se dit, et la modifier demande d’abord un client', async () => {
    const erased = { ...COCKTAIL, fulfillment: { method: 'delivery', address: null } } as const;
    const { root } = await render({ orders: [erased], companyId: null });
    expect(root.textContent).toContain('Adresse effacée');
    expect(root.querySelector('[data-customer-first]')).not.toBeNull();
    const guest = await render({ orders: [erased], companyId: null, guest: true });
    expect(guest.root.querySelector('[data-customer-first]')).toBeNull();
    expect(guest.root.querySelector('[data-order-revise]')).not.toBeNull();
  });

  it('sans client enregistré, dit par quoi commencer et n’ajoute rien', async () => {
    const { root } = await render({ orders: [], companyId: null });
    expect(root.textContent).toContain('Enregistrez d’abord le client');
    expect(root.querySelector('[data-order-add]')).toBeNull();
  });

  it('ajoute, modifie et duplique ; la page ne se relit que si le panneau a enregistré', async () => {
    const view = await render();
    await view.click('[data-order-add]');
    await view.click('[data-order-revise]');
    await view.click('[data-order-duplicate]');
    const common = { eventId: 'evt_1', companyId: 'cmp_1', days: DAYS };
    expect(view.opened).toEqual([
      { ...common, orderId: null, source: null },
      { ...common, orderId: 'ord_1', source: COCKTAIL },
      { ...common, orderId: null, source: COCKTAIL },
    ]);
    expect(view.changed()).toBe(3);

    const closed = await render({ saved: false });
    await closed.click('[data-order-add]');
    expect(closed.changed()).toBe(0);
  });

  it('avec un client sans compte, ajoute sans le droit du comptoir', async () => {
    const view = await render({ companyId: null, guest: true, granted: [] });
    await view.click('[data-order-add]');
    expect(view.opened[0]?.companyId).toBeNull();
  });

  it('mène aux produits de chaque commande, en lecture seule aussi', async () => {
    const { root } = await render({ canWrite: false });
    expect(root.textContent).toContain('Aucune ligne');
    expect(root.querySelector('[data-order-lines]')?.getAttribute('href')).toBe(
      '/evenements/evt_1/commandes/ord_1/produits',
    );
  });

  it('retire après confirmation, puis prévient la page', async () => {
    const view = await render();
    view.fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed');
    await view.fixture.whenStable();
    expect(view.archived).toEqual(['ord_1']);
    expect(view.changed()).toBe(1);
  });

  it('en lecture seule, aucun geste ; sans le droit du comptoir, le retrait seulement', async () => {
    const reader = await render({ canWrite: false });
    expect(reader.root.querySelector('button')).toBeNull();
    const writer = await render({ granted: [] });
    expect(writer.root.querySelector('[data-order-add], [data-order-revise]')).toBeNull();
    expect(writer.root.querySelector('[data-order-archive]')).not.toBeNull();
  });

  it('une commande en cours à l’atelier retient le retrait, même son bon annulé', async () => {
    const supplyOrder = {
      orderId: 'o1',
      orderNumber: 'ORD-0042',
      state: 'open',
      day: '2026-12-12',
      purchaseOrderId: 'bon_1',
      purchaseOrderVersion: 1,
    } as const;
    const { root } = await render({
      orders: [
        { ...COCKTAIL, supplyOrder },
        { ...COCKTAIL, id: 'b', supplyOrder: { ...supplyOrder, state: 'done' } },
      ],
    });
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-order-archive] button')];
    expect(buttons.map(({ disabled }) => disabled)).toEqual([true, false]);
    expect(root.querySelector('[data-order-kept]')?.textContent).toContain('ORD-0042');
  });

  it('un bon en vigueur se repère, et retient le retrait avant le clic', async () => {
    const bon = {
      id: 'bon_1',
      number: 'BC-2026-0001',
      version: 1,
      supplierId: 'lfc',
      supplierName: 'LFC',
      status: 'issued',
      lineCount: 1,
      issuedAt: '2026-12-28T13:05:00.000Z',
      changes: [],
      pendingChanges: [],
    } as const;
    const { root } = await render({
      orders: [
        { ...COCKTAIL, purchaseOrders: [bon] },
        { ...COCKTAIL, id: 'b', purchaseOrders: [{ ...bon, status: 'cancelled' }] },
      ],
    });
    expect(root.textContent).toContain('1 bon émis');
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-order-archive] button')];
    expect(buttons.map(({ disabled }) => disabled)).toEqual([true, false]);
    expect(root.querySelectorAll('[data-order-kept]')).toHaveLength(1);
  });
});
