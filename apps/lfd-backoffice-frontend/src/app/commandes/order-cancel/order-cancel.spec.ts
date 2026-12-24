import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { AdminOrderCancellability, AdminOrderRevisability } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import type { OrderCancelDialogData } from '../order-cancel-dialog/order-cancel-dialog';
import { AdminOrdersService } from '../orders.service';
import { OrderCancelComponent } from './order-cancel';

const CAN: readonly StaffPermission[] = ['b2b_orders:read', 'b2b_cancel_order:write'];

interface Harness {
  readonly fixture: ComponentFixture<OrderCancelComponent>;
  readonly cancel: ReturnType<typeof vi.fn>;
  readonly done: ReturnType<typeof vi.fn>;
  /** Clique « Annuler la commande » et rend ce que la fenêtre a reçu. */
  readonly ask: () => OrderCancelDialogData;
  /** Ferme la fenêtre, comme sa croix. */
  readonly close: () => Promise<void>;
}

function mount(
  cancellability: AdminOrderCancellability,
  permissions: readonly StaffPermission[] = CAN,
  answer: () => Promise<void> = async () => undefined,
  revisability: AdminOrderRevisability = { revisable: true },
): Harness {
  const cancel = vi.fn(answer);
  const opened: OrderCancelDialogData[] = [];
  let close = (): void => undefined;
  const open = (_dialog: unknown, config: { readonly data: OrderCancelDialogData }) => {
    opened.push(config.data);
    return { closed: new Promise<void>((resolve) => (close = resolve)) };
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AdminOrdersService, useValue: { cancel } },
      { provide: FoldPanelHostService, useValue: { open } },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderCancelComponent);
  fixture.componentRef.setInput('orderId', 'ord_1');
  fixture.componentRef.setInput('orderNumber', 'ORD-48');
  fixture.componentRef.setInput('cancellability', cancellability);
  fixture.componentRef.setInput('revisability', revisability);
  const done = vi.fn();
  fixture.componentInstance.cancelled.subscribe(done);
  fixture.detectChanges();
  return {
    fixture,
    cancel,
    done,
    ask: () => {
      el(fixture).querySelector<HTMLButtonElement>('[data-cancel-trigger]')?.click();
      const data = opened.at(-1);
      if (data === undefined) {
        throw new Error('La fenêtre devait s’ouvrir.');
      }
      return data;
    },
    close: async () => {
      close();
      await Promise.resolve();
    },
  };
}

const el = (f: ComponentFixture<OrderCancelComponent>) => f.nativeElement as HTMLElement;
const text = (f: ComponentFixture<OrderCancelComponent>) =>
  (el(f).textContent ?? '').replace(/\s+/gu, ' ');

function httpError(status: number, code: string, message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code, message } });
}

describe('annuler une commande depuis son détail staff', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('n’existe pas sans `b2b_cancel_order:write`', () => {
    const { fixture } = mount({ cancellable: true, voucher: null, refund: null }, [
      'b2b_orders:read',
    ]);

    expect(el(fixture).querySelector('[data-cancel-trigger]')).toBeNull();
  });

  it('vit dans une zone de danger fold', () => {
    const { fixture } = mount({ cancellable: true, voucher: null, refund: null });
    expect(
      el(fixture).querySelector('fold-danger-zone[data-cancel-zone] [data-cancel-trigger]'),
    ).not.toBeNull();
  });

  it('bloquée : la raison du serveur dans la zone, et aucun bouton grisé', () => {
    const reason = 'Cette commande est déjà prête : elle ne s’annule plus.';
    const { fixture } = mount({ cancellable: false, reason });

    expect(el(fixture).querySelector('[data-cancel-trigger]')).toBeNull();
    expect(el(fixture).querySelector('button[disabled]')).toBeNull();
    expect(
      el(fixture).querySelector('fold-danger-zone [data-cancel-blocked]')?.textContent,
    ).toContain(reason);
  });

  it('bloquée comme la modification, pour la même raison : la zone se tait, la bande la dit', () => {
    const reason = 'Cette commande est déjà prête : elle ne s’annule plus.';
    const { fixture } = mount({ cancellable: false, reason }, CAN, async () => undefined, {
      revisable: false,
      reason,
    });
    expect(el(fixture).querySelector('fold-danger-zone')).toBeNull();
  });

  it('bloquée pour une autre raison que la modification : la zone garde la sienne', () => {
    const { fixture } = mount(
      { cancellable: false, reason: 'Déjà facturée.' },
      CAN,
      async () => undefined,
      { revisable: false, reason: 'Déjà prête.' },
    );
    expect(el(fixture).querySelector('[data-cancel-blocked]')?.textContent).toContain(
      'Déjà facturée.',
    );
  });

  it('ouvre la fenêtre, qui nomme la commande, le bon PUIS le montant rendu (C3b, C4.9)', () => {
    const { ask, cancel } = mount({
      cancellable: true,
      voucher: {
        outcome: 'returned',
        voucherValueCents: 1_200,
        expiresAt: '2030-11-30T12:00:00.000Z',
        sentence: 'Le bon sera rendu.',
      },
      refund: { amountCents: 2_340, sentence: 'Remboursé de 23,40 €.' },
    });

    expect(ask()).toMatchObject({
      orderNumber: 'ORD-48',
      voucherSentence: 'Le bon sera rendu.',
      refundSentence: 'Remboursé de 23,40 €.',
    });
    // Ouvrir n'annule rien.
    expect(cancel).not.toHaveBeenCalled();
  });

  it('envoie le motif, et demande la relecture', async () => {
    const { ask, cancel, done } = mount({ cancellable: true, voucher: null, refund: null });

    expect(await ask().cancel('Commande passée en double')).toBeNull();

    expect(cancel).toHaveBeenCalledWith('ord_1', { reason: 'Commande passée en double' });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('rend telle quelle la phrase d’un refus 409, à la fenêtre', async () => {
    const sentence = 'Cette commande est déjà annulée.';
    const { fixture, ask, done } = mount(
      { cancellable: true, voucher: null, refund: null },
      CAN,
      async () => {
        throw httpError(409, 'orders.cancel.already_cancelled', sentence);
      },
    );

    expect(await ask().cancel('Doublon')).toBe(sentence);
    fixture.detectChanges();

    expect(done).not.toHaveBeenCalled();
    expect(el(fixture).querySelector('[data-cancel-late-error]')).toBeNull();
  });

  it('un refus arrivé après la fermeture de la fenêtre se dit dans la zone', async () => {
    const sentence = 'Cette commande est déjà annulée.';
    const { fixture, ask, close } = mount(
      { cancellable: true, voucher: null, refund: null },
      CAN,
      async () => {
        throw httpError(409, 'orders.cancel.already_cancelled', sentence);
      },
    );
    const data = ask();
    await close();
    await data.cancel('Doublon');
    fixture.detectChanges();

    expect(text(fixture)).toContain(sentence);
  });

  it('dit d’après le CODE le 500 `not_recorded`, dont le message serveur est masqué', async () => {
    const { ask } = mount({ cancellable: true, voucher: null, refund: null }, CAN, async () => {
      throw httpError(500, 'orders.cancel.not_recorded', 'Une erreur interne est survenue.');
    });

    expect(await ask().cancel('Doublon')).toBe(
      "Le paiement a été fermé chez Stripe mais l'annulation n'a pas pu être enregistrée. Relancez l'annulation.",
    );
  });
});
