import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type {
  EventDetailView,
  EventLineView,
  EventOrderView,
  EventSupplierView,
  SetEventOrderLinesPayload,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import {
  FoldComboboxComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { EventSuppliersService } from '../event-suppliers.service';
import { EventsService } from '../events.service';
import { EventPurchaseOrdersCard } from '../event-purchase-orders-card/event-purchase-orders-card';
import { EventLinesPage } from './event-lines-page';

const LFC: EventSupplierView = {
  id: 'lfc',
  name: 'LFC',
  kind: 'workshop',
  account: null,
  archivedAt: null,
};
const CUISINE: EventSupplierView = { ...LFC, id: 'cuisine', name: 'Cuisine', kind: 'external' };
const ARTICLES = [
  { sku: 'PAIN', name: 'Pain de campagne', saleUnit: 'piece' },
  { sku: 'SAUMON', name: 'Saumon', saleUnit: 'weight' },
] as const;

function line(id: string, change: Partial<EventLineView> = {}): EventLineView {
  return {
    id,
    section: null,
    label: `Produit ${id}`,
    sku: null,
    saleUnit: null,
    quantity: 2,
    unit: 'pièce',
    note: null,
    incomplete: false,
    supplierId: null,
    supplierName: null,
    ...change,
  };
}

const LINES = [
  line('a', { section: 'Pains' }),
  line('b', { section: 'Plats' }),
  line('c', { section: 'Desserts', incomplete: true }),
];

let sent: { payload: SetEventOrderLinesPayload; key: string }[];
let failSave: Error | null;
let reads: number;

beforeEach(() => {
  // jsdom ne fait pas défiler.
  Element.prototype.scrollIntoView = () => {};
  sent = [];
  failSave = null;
  reads = 0;
});

async function render(
  options: {
    lines?: readonly EventLineView[];
    suppliers?: readonly EventSupplierView[];
    granted?: readonly StaffPermission[];
    archivedAt?: string;
    orderId?: string;
    catalogueDown?: boolean;
    /** Ce qu'une autre personne a enregistré entre les deux lectures. */
    reread?: Partial<EventOrderView>;
  } = {},
) {
  const granted = options.granted ?? ['events:read', 'events:write'];
  const event: EventDetailView = {
    id: 'evt_1',
    name: 'Réveillon',
    date: '2026-12-31',
    endDate: '2026-12-31',
    applications: ['lafoliecoffee'],
    archivedAt: options.archivedAt ?? null,
    functionSheets: [],
    kind: 'customer',
    organizer: { id: 'lfc', name: 'LFC' },
    quote: null,
    orderTerms: null,
    contact: { name: 'Mme Roy', phone: null, email: null },
    orders: [
      {
        id: 'ord_1',
        name: 'Buffet',
        day: '2026-12-31',
        time: '17:30',
        fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
        lines: options.lines ?? LINES,
        linesRevision: 4,
        purchaseOrders: [],
        supplyOrder: null,
      },
    ],
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      { provide: NotifyService, useValue: { success: () => {} } },
      {
        provide: EventsService,
        useValue: {
          detail: async () => {
            reads += 1;
            return reads === 1
              ? event
              : { ...event, orders: event.orders.map((o) => ({ ...o, ...options.reread })) };
          },
          setOrderLines: async (
            _eventId: string,
            _orderId: string,
            payload: SetEventOrderLinesPayload,
            key: string,
          ) => {
            sent.push({ payload, key });
            if (failSave !== null) throw failSave;
          },
        } satisfies Pick<EventsService, 'detail' | 'setOrderLines'>,
      },
      {
        provide: EventSuppliersService,
        useValue: {
          list: async () => options.suppliers ?? [LFC, CUISINE],
          articles: async () => {
            if (options.catalogueDown === true) throw new Error('panne');
            return ARTICLES;
          },
        } satisfies Pick<EventSuppliersService, 'list' | 'articles'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventLinesPage);
  fixture.componentRef.setInput('id', 'evt_1');
  fixture.componentRef.setInput('orderId', options.orderId ?? 'ord_1');
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const nth = (selector: string, index = 0) => {
    const found = fixture.debugElement.queryAll(By.css(selector))[index];
    if (found === undefined) throw new Error(`absent : ${selector}`);
    return found;
  };
  return {
    fixture,
    root,
    settle,
    nth,
    page: fixture.componentInstance,
    click: async (selector: string, index = 0): Promise<void> => {
      const host = nth(selector, index).nativeElement as HTMLElement;
      (host.querySelector('input, button') ?? host).dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      );
      await settle();
    },
    choose: async (selector: string, value: string, index = 0): Promise<void> => {
      const box = nth(selector, index).componentInstance as FoldListboxComponent<string>;
      box.selectionChange.emit(value);
      await settle();
    },
    type: async (text: string, index = 0): Promise<void> => {
      const field = (nth('[data-line-product]', index).nativeElement as HTMLElement).querySelector(
        'input',
      );
      if (field === null) throw new Error('champ absent');
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    },
    save: () => root.querySelector<HTMLButtonElement>('[data-lines-save]'),
  };
}

describe('EventLinesPage', () => {
  it('« tout sauf les plats est pour LFC » : tout cocher, décocher la rubrique, choisir', async () => {
    const view = await render();
    await view.click('[data-bulk-all]');
    await view.click('[data-bulk-section]', 1);
    await view.choose('[data-bulk-supplier]', 'lfc');
    await view.click('[data-bulk-assign]');
    expect(view.root.querySelector('[data-lines-summary]')?.textContent).toContain('LFC');
    await view.click('[data-lines-save]');
    expect(sent[0]?.payload.expectedRevision).toBe(4);
    expect(sent[0]?.payload.lines.map(({ supplierId }) => supplierId)).toEqual([
      'lfc',
      null,
      'lfc',
    ]);
  });

  it('ajoute une ligne et y place le curseur ; un produit choisi va à l’atelier', async () => {
    const view = await render({ lines: [] });
    await view.click('[data-line-add]');
    expect(document.activeElement?.closest('[data-line-product]')).not.toBeNull();
    await view.type('saum');
    const box = view.nth('[data-line-product]').componentInstance as FoldComboboxComponent<string>;
    const option = document.querySelector<HTMLElement>('[data-line-product] [role="option"]');
    expect(option?.textContent).toContain('Saumon');
    option?.click();
    await view.settle();
    expect(box.value()).toBe('SAUMON');
    expect(view.root.textContent).toContain('Quantité en grammes');
    const quantity = view.nth('[data-line-quantity]').componentInstance as FoldNumberInputComponent;
    quantity.value.set(1250);
    await view.settle();
    expect(view.root.querySelector('[data-line-quantity]')?.textContent).toContain('1,25');
    await view.click('[data-lines-save]');
    expect(sent[0]?.payload.lines).toEqual([
      {
        id: null,
        section: null,
        label: 'Saumon',
        sku: 'SAUMON',
        quantity: 1250,
        unit: null,
        note: null,
        incomplete: false,
        supplierId: 'lfc',
      },
    ]);
  });

  it('confier un produit du catalogue à un autre s’explique, et se corrige', async () => {
    const bread = line('a', {
      sku: 'PAIN',
      saleUnit: 'piece',
      unit: null,
      label: 'Pain d’avant',
      supplierId: 'lfc',
    });
    const view = await render({ lines: [bread] });
    expect(view.save()?.disabled).toBe(true);
    await view.choose('[data-line-supplier]', 'cuisine');
    expect(view.root.querySelector('[data-line-workshop]')?.textContent).toContain(
      'Seul l’atelier',
    );
    expect(view.save()?.disabled).toBe(true);
    await view.click('[data-line-detach]');
    await view.click('[data-lines-save]');
    expect(sent[0]?.payload.lines[0]).toMatchObject({
      sku: null,
      label: 'Pain d’avant',
      unit: 'pièce',
      supplierId: 'cuisine',
    });
  });

  it('monte, duplique et retire ; le bouton de déplacement garde le curseur', async () => {
    const view = await render();
    await view.click('[data-line-up]', 2);
    expect(document.activeElement?.closest('[data-line-up]')).not.toBeNull();
    await view.click('[data-line-duplicate]', 0);
    await view.click('[data-line-remove]', 3);
    await view.click('[data-lines-save]');
    expect(sent[0]?.payload.lines.map(({ id }) => id)).toEqual(['a', null, 'c']);
  });

  it('un 409 garde la saisie ; seule la confirmation recharge', async () => {
    const view = await render();
    await view.type('Gratin', 1);
    failSave = new HttpErrorResponse({
      status: 409,
      error: { code: 'events.line.outdated', message: 'Une autre personne a enregistré.' },
    });
    await view.click('[data-lines-save]');
    expect(view.root.querySelector('[data-refusal]')).not.toBeNull();
    expect(view.root.querySelector('[data-dirty]')).not.toBeNull();
    expect(reads).toBe(1);
    (view.nth('[data-reload]').componentInstance as FoldInlineConfirmComponent).confirmed.emit('');
    await view.settle();
    expect(reads).toBe(2);
    expect(view.root.querySelector('[data-dirty]')).toBeNull();
  });

  it('un autre refus se dit sans proposer d’abandonner la saisie', async () => {
    const view = await render();
    await view.type('Gratin', 1);
    failSave = new HttpErrorResponse({
      status: 409,
      error: { code: 'events.line.supplier_archived', message: 'Fournisseur archivé.' },
    });
    await view.click('[data-lines-save]');
    expect(view.root.querySelector('[data-refusal]')?.textContent).toContain('Fournisseur archivé');
    expect(view.root.querySelector('[data-reload]')).toBeNull();
  });

  it('le même envoi rejoué garde sa clé, une saisie corrigée en prend une autre', async () => {
    const view = await render();
    await view.type('Gratin', 1);
    failSave = new Error('réseau');
    await view.click('[data-lines-save]');
    await view.click('[data-lines-save]');
    await view.type('Gratin dauphinois', 1);
    await view.click('[data-lines-save]');
    const keys = sent.map(({ key }) => key);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('retient la première sortie, et de nouveau si la saisie reprend', async () => {
    const view = await render();
    expect(view.page.canLeave()).toBe(true);
    await view.type('Gratin');
    expect(view.page.canLeave()).toBe(false);
    await view.settle();
    expect(view.root.querySelector('[data-leave-warned]')).not.toBeNull();
    await view.type('Gratin dauphinois');
    expect(view.page.canLeave()).toBe(false);
    expect(view.page.canLeave()).toBe(true);
  });

  it('sans fournisseur, mène à leur écran ; sans catalogue, le libellé libre reste', async () => {
    const view = await render({ suppliers: [], catalogueDown: true });
    expect(view.root.querySelector('[data-no-supplier] a')?.getAttribute('href')).toBe(
      '/evenements/fournisseurs',
    );
    expect(view.root.querySelector('[data-catalogue-failed]')).not.toBeNull();
    await view.type('Gratin');
    expect(view.save()?.disabled).toBe(false);
  });

  it('sans le droit d’écrire, ou archivé, tout se lit et rien ne se modifie', async () => {
    const reader = await render({ granted: ['events:read'] });
    expect(reader.root.textContent).toContain('Produit a');
    expect(reader.root.querySelector('app-event-line-row, [data-lines-save]')).toBeNull();
    const archived = await render({ archivedAt: '2026-12-01T10:00:00.000Z' });
    expect(archived.root.querySelector('[data-archived]')).not.toBeNull();
    expect(archived.root.querySelector('[data-lines-save]')).toBeNull();
  });

  it('dit qu’une commande retirée n’est plus là', async () => {
    const view = await render({ orderId: 'gone' });
    expect(view.root.querySelector('[data-missing-order]')).not.toBeNull();
  });

  describe('relire après un geste sur un bon', () => {
    const REREAD = { lines: [line('z')], linesRevision: 5 };
    const reread = async (typed: boolean) => {
      const view = await render({ reread: REREAD });
      if (typed) await view.type('Gratin');
      const card = view.fixture.debugElement.query(By.directive(EventPurchaseOrdersCard))
        .componentInstance as EventPurchaseOrdersCard;
      await card.refresh()();
      await view.settle();
      return { view, card };
    };

    it('sans saisie en cours, montre ce que l’autre a enregistré', async () => {
      const { view, card } = await reread(false);
      expect(view.root.querySelectorAll('app-event-line-row')).toHaveLength(1);
      expect(card.order().linesRevision).toBe(5);
    });

    it('garde la saisie et sa révision : l’enregistrer reste refusable', async () => {
      const { view } = await reread(true);
      expect(view.root.querySelectorAll('app-event-line-row')).toHaveLength(3);
      await view.click('[data-lines-save]');
      expect(sent[0]?.payload.expectedRevision).toBe(4);
      expect(sent[0]?.payload.lines[0]?.label).toBe('Gratin');
    });
  });
});
