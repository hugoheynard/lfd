import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { FoldPanelHostService } from 'fold-ng';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClientExternalOrderNumber } from '../../cart/external-order-number.service';
import { ClientContext } from '../../client-context.service';
import { ORDERS_FR } from '../../copy/screens/orders.copy';
import { ExternalOrderNumberDialog } from '../external-order-number-dialog/external-order-number-dialog';
import {
  type ExternalOrderNumberRow,
  OrderExternalNumberSection,
} from './order-external-number-section';

const ROW: ExternalOrderNumberRow = {
  id: 'o-1',
  reference: 'ORD-1042',
  status: 'received',
  site: null,
};

interface Mounted {
  readonly fixture: ComponentFixture<OrderExternalNumberSection>;
  readonly opened: unknown[];
  readonly corrected: number[];
  readonly el: HTMLElement;
}

async function mount(
  row: ExternalOrderNumberRow,
  accepted: boolean,
  closeWith: 'saved' | 'frozen' | undefined = undefined,
): Promise<Mounted> {
  const opened: unknown[] = [];
  const corrected: number[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderExternalNumberSection],
    providers: [
      {
        provide: ClientExternalOrderNumber,
        useValue: {
          accepted: signal(accepted),
          ensure: () => undefined,
        } satisfies Pick<ClientExternalOrderNumber, 'accepted' | 'ensure'>,
      },
      { provide: ClientContext, useValue: { prefix: signal('cmp_1') } },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (component: unknown, options: unknown) => {
            opened.push([component, options]);
            return { closed: Promise.resolve(closeWith) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderExternalNumberSection);
  fixture.componentRef.setInput('order', row);
  fixture.componentInstance.corrected.subscribe(() => corrected.push(1));
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, opened, corrected, el: fixture.nativeElement as HTMLElement };
}

const button = (mounted: Mounted): HTMLButtonElement | null =>
  mounted.el.querySelector('[data-external-order-number-correct]');

async function open(mounted: Mounted): Promise<void> {
  button(mounted)?.click();
  for (let pass = 0; pass < 3; pass += 1) {
    await mounted.fixture.whenStable();
    mounted.fixture.detectChanges();
  }
}

describe('OrderExternalNumberSection', () => {
  // `dialogSide()` lit la largeur au clic : au bureau, ici.
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
  afterEach(() => vi.unstubAllGlobals());

  it('la société en donne, sans référence : « Ajouter »', async () => {
    const mounted = await mount(ROW, true);

    expect(button(mounted)?.textContent).toContain(ORDERS_FR.externalOrderNumberAdd);
  });

  it('une référence portée : « Corriger », même réglage décoché (effacer reste permis)', async () => {
    const mounted = await mount({ ...ROW, externalOrderNumber: 'PO-1' }, false);

    expect(button(mounted)?.textContent).toContain(ORDERS_FR.externalOrderNumberChange);
  });

  it('ni référence ni réglage : rien à proposer', async () => {
    const mounted = await mount(ROW, false);

    expect(button(mounted)).toBeNull();
  });

  it('une commande annulée : rien à proposer', async () => {
    const mounted = await mount({ ...ROW, status: 'cancelled' }, true);

    expect(button(mounted)).toBeNull();
  });

  it('la commande d’un site, vue du principal : rien à proposer', async () => {
    const mounted = await mount({ ...ROW, site: 'Chalet B' }, true);

    expect(button(mounted)).toBeNull();
  });

  it('ouvre la correction avec ce que porte la commande', async () => {
    const mounted = await mount({ ...ROW, externalOrderNumber: 'PO-1' }, true, 'saved');

    await open(mounted);

    expect(mounted.opened).toEqual([
      [
        ExternalOrderNumberDialog,
        {
          side: 'center',
          data: { orderId: 'o-1', reference: 'ORD-1042', current: 'PO-1', accepted: true },
        },
      ],
    ]);
    expect(mounted.corrected).toEqual([1]);
  });

  it('figée par la comptabilité : le bouton disparaît, rien à relire', async () => {
    const mounted = await mount(ROW, true, 'frozen');

    await open(mounted);

    expect(button(mounted)).toBeNull();
    expect(mounted.corrected).toEqual([]);
  });
});
