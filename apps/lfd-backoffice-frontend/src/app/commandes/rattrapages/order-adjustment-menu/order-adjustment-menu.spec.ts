import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OrderAdjustmentStateView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { proposal } from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { OrderAdjustmentMenu } from './order-adjustment-menu';

/**
 * Ce que ces cas tiennent : la règle des gestes du pointage, lue sur l'état
 * de la commande — ni pointée ni sous une proposition, le droit d'écrire ;
 * les gestes du livré sur une commande remise ; la proposition vivante en
 * tête, à décider ailleurs ; rien lu sans le droit de lire.
 */

const READER: readonly StaffPermission[] = ['b2b_accounting_adjustments:read'];
const WRITER: readonly StaffPermission[] = [...READER, 'b2b_accounting_adjustments:write'];

const state = (over: Partial<OrderAdjustmentStateView> = {}): OrderAdjustmentStateView => ({
  orderId: 'ord_1',
  receivedOn: '2026-11-27',
  pointed: false,
  pendingProposal: null,
  draftGestures: [],
  ...over,
});

async function render(
  permissions: readonly StaffPermission[],
  reading: OrderAdjustmentStateView,
  compact = false,
) {
  let reads = 0;
  TestBed.configureTestingModule({
    imports: [OrderAdjustmentMenu],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          orderAdjustmentState: (): Promise<OrderAdjustmentStateView> => {
            reads += 1;
            return Promise.resolve(reading);
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => permissions.includes(p) },
      },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      {
        provide: FoldPanelHostService,
        useValue: { open: () => ({ closed: Promise.resolve(false) }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderAdjustmentMenu);
  fixture.componentRef.setInput('order', {
    id: 'ord_1',
    orderNumber: 'CMD-2026-0042',
    customerLabel: 'Café des Arts',
  });
  fixture.componentRef.setInput('compact', compact);
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return {
    page: fixture.nativeElement as HTMLElement,
    menu: fixture.componentInstance,
    reads: () => reads,
  };
}

describe('OrderAdjustmentMenu', () => {
  it('avec le droit d’écrire, une commande remise ni pointée : le menu « Rattrapage »', async () => {
    const { page } = await render(WRITER, state());
    expect(page.querySelector('[data-adjustment-menu]')?.textContent).toContain('Rattrapage');
  });

  it('« Revoir le bon remis » remplace les trois gestes du livré ; un ancien brouillon se reprend', async () => {
    const fresh = await render(WRITER, state());
    expect(fresh.menu['oldDrafts']()).toEqual({
      correction: false,
      supplement: false,
      substitution: false,
    });
    TestBed.resetTestingModule();

    const resumed = await render(WRITER, state({ draftGestures: ['delivered_correction'] }));
    expect(resumed.menu['oldDrafts']().correction).toBe(true);
  });

  it('sans le droit d’écrire, pas de menu', async () => {
    const { page } = await render(READER, state());
    expect(page.querySelector('[data-adjustment-menu]')).toBeNull();
  });

  it('une commande pointée : pas de menu, jusqu’au dépointage', async () => {
    const { page } = await render(WRITER, state({ pointed: true }));
    expect(page.querySelector('[data-adjustment-menu]')).toBeNull();
  });

  it('une proposition vivante : elle paraît en tête, avec le chemin pour la décider', async () => {
    const { page } = await render(WRITER, state({ pendingProposal: proposal() }));
    expect(page.querySelector('[data-adjustment-menu]')).toBeNull();
    expect(page.querySelector('[data-adjustment-pending]')).not.toBeNull();
    expect(page.querySelector('[data-adjustment-to-approve-link]')?.getAttribute('href')).toBe(
      '/commandes/rattrapages-a-valider',
    );
  });

  it('dans la bande de tête, une proposition tient en un badge, sans carte', async () => {
    const { page } = await render(WRITER, state({ pendingProposal: proposal() }), true);
    expect(page.querySelector('[data-adjustment-pending]')?.textContent).toContain(
      'Rattrapage à valider',
    );
    expect(page.querySelector('app-proposal-card')).toBeNull();
  });

  it('une commande jamais remise : le menu, mais pas « Revoir le bon remis »', async () => {
    const { page, menu } = await render(WRITER, state({ receivedOn: null }));
    expect(page.querySelector('[data-adjustment-menu]')).not.toBeNull();
    expect(menu['handedOver']()).toBe(false);
  });

  it('sans le droit de lire, rien n’est lu', async () => {
    const { page, reads } = await render([], state());
    expect(reads()).toBe(0);
    expect(page.textContent?.trim()).toBe('');
  });
});
