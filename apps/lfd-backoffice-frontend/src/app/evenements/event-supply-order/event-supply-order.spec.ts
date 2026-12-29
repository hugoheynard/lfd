import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  EventOrderView,
  EventPurchaseOrderView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { purchaseOrderRows } from '../event-purchase-orders';
import { EventSupplyOrder } from './event-supply-order';

const BON: EventPurchaseOrderView = {
  id: 'b1',
  number: 'BC-2026-0001',
  version: 1,
  supplierId: 'lfc',
  supplierName: 'LFC',
  status: 'issued',
  lineCount: 1,
  issuedAt: '2026-12-28T13:05:00.000Z',
  changes: [],
  pendingChanges: [],
};
const ORDER: EventOrderView = {
  id: 'ord_1',
  name: 'Buffet',
  day: '2026-12-31',
  time: '17:30',
  fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
  lines: [],
  linesRevision: 1,
  purchaseOrders: [BON],
  supplyOrder: null,
};
const PLACED = {
  orderId: 'o1',
  orderNumber: 'ORD-0042',
  state: 'open',
  day: '2026-12-31',
  purchaseOrderId: 'b1',
  purchaseOrderVersion: 1,
} as const;
const ALL: readonly StaffPermission[] = [
  'b2b_place_order:write',
  'b2b_counter:read',
  'b2b_orders:read',
];

function render(
  change: Partial<EventOrderView> = {},
  options: { granted?: readonly StaffPermission[]; canWrite?: boolean; account?: boolean } = {},
): HTMLElement {
  const granted = options.granted ?? ALL;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const order = { ...ORDER, ...change };
  const fixture = TestBed.createComponent(EventSupplyOrder);
  fixture.componentRef.setInput('eventId', 'evt_1');
  fixture.componentRef.setInput('order', order);
  fixture.componentRef.setInput('row', purchaseOrderRows(order)[0]);
  fixture.componentRef.setInput('workshops', new Set(['lfc']));
  fixture.componentRef.setInput('canWrite', options.canWrite ?? true);
  fixture.componentRef.setInput('customerHasAccount', options.account ?? false);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('EventSupplyOrder', () => {
  it('« Commander » ouvre la saisie d’un particulier avec l’événement, le bon et le retour', () => {
    const href = render().querySelector('[data-supply-place]')?.getAttribute('href');
    const url = new URL(href ?? '', 'http://x');
    expect(url.pathname).toBe('/nouvelle-commande/particulier');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      evenement: 'evt_1',
      bon: 'b1',
      retour: '/evenements/evt_1/commandes/ord_1/produits',
    });
  });

  it('demande les deux droits d’écriture, et dit celui qui manque pour choisir la personne', () => {
    const none = render({}, { granted: ['b2b_counter:read'] });
    expect(none.querySelector('[data-supply-place], [data-supply-hold]')).toBeNull();
    expect(render({}, { canWrite: false }).querySelector('[data-supply-place]')).toBeNull();
    const counter = render({}, { granted: ['b2b_place_order:write'] });
    expect(counter.querySelector('[data-supply-place]')).toBeNull();
    expect(counter.querySelector('[data-supply-hold]')?.textContent).toContain('b2b_counter:read');
  });

  it('un client avec un compte ne passe pas par là, et l’écran dit pourquoi', () => {
    const el = render({}, { account: true });
    expect(el.querySelector('[data-supply-place]')).toBeNull();
    expect(el.querySelector('[data-supply-hold]')?.textContent).toContain('a un compte');
  });

  it('un bon à réémettre le dit d’abord, sans interdire', () => {
    const pendingChanges = [{ kind: 'changed', label: 'Pizzas', from: '4', to: '8' }] as const;
    const el = render({ purchaseOrders: [{ ...BON, pendingChanges }] });
    expect(el.querySelector('[data-supply-reissue]')).not.toBeNull();
    expect(el.querySelector('[data-supply-place]')).not.toBeNull();
  });

  it('une commande passée se montre avec son état et son lien ; un autre jour alerte', () => {
    const el = render({ supplyOrder: { ...PLACED, day: '2027-01-02' } });
    expect(el.querySelector('[data-supply-link]')?.getAttribute('href')).toBe('/commandes/o1');
    expect(el.querySelector('[data-supply-order]')?.textContent).toContain('En cours');
    expect(el.querySelector('[data-supply-other-day]')?.textContent).toContain('2 janvier 2027');
    expect(el.querySelector('[data-supply-place]')).toBeNull();
  });

  it('annulée, elle se commande de nouveau ; sans droit de lecture, le numéro reste sans lien', () => {
    const el = render(
      { supplyOrder: { ...PLACED, state: 'cancelled' } },
      { granted: ['b2b_place_order:write', 'b2b_counter:read'] },
    );
    expect(el.querySelector('[data-supply-place]')?.textContent.trim()).toBe(
      'Commander de nouveau',
    );
    expect(el.querySelector('[data-supply-link]')).toBeNull();
    expect(el.textContent).toContain('ORD-0042');
  });
});
