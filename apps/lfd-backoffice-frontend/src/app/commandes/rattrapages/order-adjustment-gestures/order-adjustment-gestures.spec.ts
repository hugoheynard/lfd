import { TestBed } from '@angular/core/testing';
import type { PointageOrderView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveredCorrectionDialog } from '../delivered-correction-dialog/delivered-correction-dialog';
import { DeliveredSupplementDialog } from '../delivered-supplement-dialog/delivered-supplement-dialog';
import {
  ObservedCancellationDialog,
  type KeptOrderChoice,
} from '../observed-cancellation-dialog/observed-cancellation-dialog';
import { SubstitutionDialog } from '../substitution-dialog/substitution-dialog';
import { DeliveredReviewDialog } from '../delivered-review-dialog/delivered-review-dialog';
import { OrderAdjustmentGestures } from './order-adjustment-gestures';

/**
 * Ce que ces cas tiennent : « Constater l'annulation » s'offre sur un bon pas
 * pointé qu'aucune proposition n'attend ; les trois gestes du livré, en plus,
 * sur un bon remis seulement ; sans le droit d'écrire, rien ; chaque geste
 * ouvre son dialogue par-dessus, avec la commande et son client — la commande
 * gardée d'un doublon parmi les AUTRES bons —, et seul un succès se dit. Des
 * jours seulement affichés : aucun n'est comparé à l'horloge.
 */

const WRITER: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:read',
  'b2b_accounting_adjustments:write',
];

const order = (over: Partial<PointageOrderView> = {}): PointageOrderView => ({
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  companyId: 'co_1',
  receivedOn: '2026-11-12',
  settledOn: '2026-11-12',
  totalCents: 4_250,
  gaps: [],
  heldForPointage: true,
  pointage: null,
  draftGestures: [],
  ...over,
});

const SIBLINGS: readonly KeptOrderChoice[] = [
  { orderId: 'ord_1', label: 'CMD-2026-0042' },
  { orderId: 'ord_2', label: 'CMD-2026-0043' },
];

interface Setup {
  readonly order?: PointageOrderView;
  readonly permissions?: readonly StaffPermission[];
  readonly done?: boolean;
  readonly deliveredOnly?: boolean;
}

async function render(setup: Setup = {}) {
  const opened: { component: unknown; options: { stack?: boolean; data: unknown } }[] = [];
  let proposed = 0;
  TestBed.configureTestingModule({
    imports: [OrderAdjustmentGestures],
    providers: [
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => (setup.permissions ?? WRITER).includes(p) },
      },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (component: unknown, options: { stack?: boolean; data: unknown }) => {
            opened.push({ component, options });
            return { closed: Promise.resolve(setup.done === true ? 'proposed' : undefined) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderAdjustmentGestures);
  fixture.componentRef.setInput('order', setup.order ?? order());
  fixture.componentRef.setInput('payerName', 'Café des Arts');
  fixture.componentRef.setInput('siblings', SIBLINGS);
  if (setup.deliveredOnly !== undefined) {
    fixture.componentRef.setInput('deliveredOnly', setup.deliveredOnly);
  }
  fixture.componentInstance.proposed.subscribe(() => {
    proposed += 1;
  });
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const click = async (selector: string): Promise<void> => {
    const before = opened.length;
    page.querySelector<HTMLButtonElement>(selector)?.click();
    // « Revoir le bon remis » se charge à la demande : attendre son import.
    for (let tries = 0; tries < 80 && opened.length === before; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await fixture.whenStable();
  };
  return { page, opened, click, proposed: () => proposed };
}

describe('OrderAdjustmentGestures', () => {
  it('sur un bon remis, « Revoir le bon remis » et l’annulation, sans les trois anciens gestes', async () => {
    const { page } = await render();

    expect(page.querySelector('[data-propose-cancellation="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-propose-review="ord_1"]')?.textContent).toContain(
      'Revoir le bon remis',
    );
    expect(page.querySelector('[data-propose-correction]')).toBeNull();
    expect(page.querySelector('[data-propose-supplement]')).toBeNull();
    expect(page.querySelector('[data-propose-substitution]')).toBeNull();
  });

  it('un brouillon d’un ancien geste se reprend dans son ancienne fenêtre', async () => {
    const { page } = await render({
      order: order({ hasDraft: true, draftGestures: ['delivered_correction', 'substitution'] }),
    });

    expect(page.querySelector('[data-propose-correction="ord_1"]')?.textContent).toContain(
      'Reprendre : corriger le livré',
    );
    expect(page.querySelector('[data-propose-supplement]')).toBeNull();
    expect(page.querySelector('[data-propose-substitution="ord_1"]')).not.toBeNull();
  });

  it('sur une offerte, « Revoir le bon remis », jamais l’annulation', async () => {
    const { page, opened, click } = await render({
      order: order({ totalCents: 0, heldForPointage: false, settledOn: null }),
      deliveredOnly: true,
    });

    expect(page.querySelector('[data-propose-cancellation]')).toBeNull();
    await click('[data-propose-review="ord_1"]');
    expect(opened[0]?.component).toBe(DeliveredReviewDialog);
  });

  it('sur un bon pas remis, seule l’annulation', async () => {
    const { page } = await render({
      order: order({ receivedOn: null, gaps: ['delivery_unknown'] }),
    });

    expect(page.querySelector('[data-propose-cancellation]')).not.toBeNull();
    expect(page.querySelector('[data-propose-review]')).toBeNull();
  });

  it('rien sur un bon pointé, sur une proposition qui attend, ni sans le droit d’écrire', async () => {
    const pointed = await render({
      order: order({
        pointage: { pointedAt: '2026-11-28T08:30:00.000Z', pointedByStaffId: 'st_1', note: '' },
      }),
    });
    expect(pointed.page.querySelector('button')).toBeNull();
    TestBed.resetTestingModule();

    const pending = await render({ order: order({ gaps: ['proposal_pending'] }) });
    expect(pending.page.querySelector('button')).toBeNull();
    TestBed.resetTestingModule();

    const reader = await render({ permissions: ['b2b_accounting_adjustments:read'] });
    expect(reader.page.querySelector('button')).toBeNull();
  });

  it('chaque geste ouvre son dialogue par-dessus, avec la commande et son client', async () => {
    const { opened, click } = await render({
      order: order({
        hasDraft: true,
        draftGestures: ['delivered_correction', 'supplement', 'substitution'],
      }),
    });

    await click('[data-propose-review="ord_1"]');
    await click('[data-propose-correction="ord_1"]');
    await click('[data-propose-supplement="ord_1"]');
    await click('[data-propose-substitution="ord_1"]');

    expect(opened.map((entry) => entry.component)).toEqual([
      DeliveredReviewDialog,
      DeliveredCorrectionDialog,
      DeliveredSupplementDialog,
      SubstitutionDialog,
    ]);
    for (const entry of opened) {
      expect(entry.options.stack).toBe(true);
      expect(entry.options.data).toMatchObject({
        orderId: 'ord_1',
        orderNumber: 'CMD-2026-0042',
        payerName: 'Café des Arts',
      });
    }
  });

  it('l’annulation choisit la commande gardée parmi les autres bons', async () => {
    const { opened, click } = await render();

    await click('[data-propose-cancellation="ord_1"] button');

    expect(opened[0]?.component).toBe(ObservedCancellationDialog);
    expect(opened[0]?.options.data).toEqual({
      orderId: 'ord_1',
      orderNumber: 'CMD-2026-0042',
      payerName: 'Café des Arts',
      keptChoices: [{ orderId: 'ord_2', label: 'CMD-2026-0043' }],
    });
  });

  it('seul un succès se dit', async () => {
    const abandoned = await render();
    await abandoned.click('[data-propose-review="ord_1"]');
    expect(abandoned.proposed()).toBe(0);
    TestBed.resetTestingModule();

    const done = await render({ done: true });
    await done.click('[data-propose-review="ord_1"]');
    expect(done.proposed()).toBe(1);
  });
});
