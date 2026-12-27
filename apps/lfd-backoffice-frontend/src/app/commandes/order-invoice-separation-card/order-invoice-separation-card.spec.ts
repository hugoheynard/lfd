import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import type { InvoiceSeparationView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { AdminOrdersService } from '../orders.service';
import {
  OrderInvoiceSeparationCard,
  type InvoiceSeparationOrder,
} from './order-invoice-separation-card';

const ORDER: InvoiceSeparationOrder = {
  id: 'ord_1',
  companyId: 'cmp_chalet',
  settlement: 'account',
};

const USUAL: InvoiceSeparationView = {
  concerned: true,
  separateOrder: null,
  refusal: null,
  expectedPeriodLabel: 'du 1er au 31 décembre',
  invoiceNumber: null,
};

const APART: InvoiceSeparationView = {
  ...USUAL,
  separateOrder: { orderId: 'ord_1', orderNumber: 'CMD-1' },
};

interface Scene {
  readonly order?: InvoiceSeparationOrder;
  readonly read?: () => Promise<InvoiceSeparationView>;
  readonly write?: () => Promise<void>;
  readonly granted?: readonly StaffPermission[];
}

async function settle(fixture: ComponentFixture<OrderInvoiceSeparationCard>): Promise<void> {
  for (let pass = 0; pass < 3; pass += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
}

async function render(scene: Scene = {}) {
  const asked: string[] = [];
  const sent: unknown[] = [];
  let changes = 0;
  const granted = scene.granted ?? ['b2b_place_order:write'];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AdminOrdersService,
        useValue: {
          invoiceSeparation: (orderId: string) => {
            asked.push(orderId);
            return scene.read?.() ?? Promise.resolve(USUAL);
          },
          setInvoiceSeparation: (orderId: string, payload: { readonly separate: boolean }) => {
            sent.push([orderId, payload]);
            return scene.write?.() ?? Promise.resolve();
          },
        } satisfies Pick<AdminOrdersService, 'invoiceSeparation' | 'setInvoiceSeparation'>,
      },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderInvoiceSeparationCard);
  fixture.componentInstance.changed.subscribe(() => (changes += 1));
  fixture.componentRef.setInput('order', scene.order ?? ORDER);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    asked,
    sent,
    changes: () => changes,
    find: (name: string) => host.querySelector<HTMLElement>(`[data-${name}]`),
    text: (name: string) =>
      host.querySelector(`[data-${name}]`)?.textContent.replace(/\s+/gu, ' ').trim() ?? null,
  };
}

const showing = (view: InvoiceSeparationView, granted?: readonly StaffPermission[]) =>
  render({ read: () => Promise.resolve(view), ...(granted === undefined ? {} : { granted }) });

describe('OrderInvoiceSeparationCard — ce qu’elle dit', () => {
  it('la facture habituelle, sa période, et « Facturer à part »', async () => {
    const card = await render();

    expect(card.text('invoice-separation-kind')).toBe('Facture habituelle');
    expect(card.text('invoice-separation-period')).toBe('du 1er au 31 décembre');
    expect(card.text('invoice-separation-set')).toBe('Facturer à part');
  });

  it('facturée à part, sans période : elle attend la remise', async () => {
    const card = await showing({ ...APART, expectedPeriodLabel: null });

    expect(card.text('invoice-separation-kind')).toBe('Facturée à part');
    expect(card.text('invoice-separation-period')).toBe('Attend la remise de la commande');
    expect(card.text('invoice-separation-set')).toBe('Remettre sur la facture habituelle');
  });

  it('un complément renvoie à la commande de sa facture', async () => {
    const card = await showing({
      ...USUAL,
      separateOrder: { orderId: 'ord_0', orderNumber: 'CMD-0' },
      refusal: 'Un complément suit la facture de sa commande.',
    });

    expect(card.text('invoice-separation-kind')).toBe('Avec la commande CMD-0');
    expect(card.find('invoice-separation-origin')?.getAttribute('href')).toBe('/commandes/ord_0');
    expect(card.find('invoice-separation-set')).toBeNull();
  });

  it('facturée : son numéro, et le refus à la place du geste', async () => {
    const card = await showing({
      ...APART,
      expectedPeriodLabel: null,
      invoiceNumber: 'FA-1',
      refusal: 'Déjà facturée : FA-1.',
    });

    expect(card.text('invoice-separation-number')).toBe('FA-1');
    expect(card.find('invoice-separation-period')).toBeNull();
    expect(card.text('invoice-separation-refusal')).toBe('Déjà facturée : FA-1.');
    expect(card.find('invoice-separation-set')).toBeNull();
  });

  it('engagée sans facture : elle ne dit pas attendre la remise', async () => {
    const card = await showing({
      ...USUAL,
      expectedPeriodLabel: null,
      refusal: 'Déjà dans un prélèvement.',
    });

    expect(card.find('invoice-separation-period')).toBeNull();
    expect(card.text('invoice-separation-refusal')).toBe('Déjà dans un prélèvement.');
  });

  it('non concernée : rien ; hors du compte : rien n’est même lu', async () => {
    const unconcerned = await showing({ ...USUAL, concerned: false });
    expect(unconcerned.find('order-invoice-separation')).toBeNull();

    const paid = await render({ order: { ...ORDER, settlement: 'paid' } });
    expect(paid.asked).toEqual([]);
    expect(paid.find('order-invoice-separation')).toBeNull();
  });

  it('illisible : l’échec est dit, le geste n’est pas proposé', async () => {
    const card = await render({ read: () => Promise.reject(new Error('503')) });

    expect(card.find('invoice-separation-unread')).not.toBeNull();
    expect(card.find('invoice-separation-set')).toBeNull();
  });

  it('sans le droit de passer commande : la facture se lit, sans geste', async () => {
    const card = await showing(USUAL, []);

    expect(card.text('invoice-separation-kind')).toBe('Facture habituelle');
    expect(card.find('invoice-separation-set')).toBeNull();
  });
});

describe('OrderInvoiceSeparationCard — le geste', () => {
  it('met à part, prévient la fiche, et se relit avec elle', async () => {
    let view = USUAL;
    const card = await render({
      read: () => Promise.resolve(view),
      write: () => {
        view = APART;
        return Promise.resolve();
      },
    });

    card.find('invoice-separation-set')?.click();
    await settle(card.fixture);
    expect(card.sent).toEqual([['ord_1', { separate: true }]]);
    expect(card.changes()).toBe(1);

    card.fixture.componentRef.setInput('order', { ...ORDER });
    await settle(card.fixture);
    expect(card.asked).toEqual(['ord_1', 'ord_1']);
    expect(card.text('invoice-separation-kind')).toBe('Facturée à part');
  });

  it('remet sur la facture habituelle', async () => {
    const card = await showing(APART);

    card.find('invoice-separation-set')?.click();
    await settle(card.fixture);

    expect(card.sent).toEqual([['ord_1', { separate: false }]]);
  });

  it('un refus du serveur se lit en clair, et la fiche ne se relit pas', async () => {
    const card = await render({
      write: () =>
        Promise.reject(
          new HttpErrorResponse({
            status: 409,
            error: { code: 'invoice_separation.already_engaged', message: 'Facturée : FA-2.' },
          }),
        ),
    });

    card.find('invoice-separation-set')?.click();
    await settle(card.fixture);

    expect(card.text('invoice-separation-error')).toBe('Facturée : FA-2.');
    expect(card.changes()).toBe(0);
  });
});
