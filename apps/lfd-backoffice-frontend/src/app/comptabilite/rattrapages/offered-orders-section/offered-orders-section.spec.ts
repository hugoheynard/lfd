import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PointageOfferedOrderView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveredReviewDialog } from '../../../commandes/rattrapages/delivered-review-dialog/delivered-review-dialog';
import { OfferedOrdersSection } from './offered-orders-section';

/**
 * Ce que ces cas tiennent : une offerte se range sous son client, marquée
 * « Offerte », avec sa valeur offerte et le sous-compte qui l'a commandée ;
 * ses trois gestes du livré ouvrent leurs dialogues, jamais l'annulation ;
 * une proposition faite se dit. Des jours seulement affichés.
 */

const WRITER: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:read',
  'b2b_accounting_adjustments:write',
];

const offered = (over: Partial<PointageOfferedOrderView> = {}): PointageOfferedOrderView => ({
  orderId: 'off_1',
  orderNumber: 'CMD-2026-0099',
  companyId: 'co_1',
  receivedOn: '2026-11-12',
  settledOn: null,
  totalCents: 0,
  gaps: [],
  heldForPointage: false,
  pointage: null,
  draftGestures: [],
  payerCompanyId: 'co_1',
  payerName: 'Café des Arts SARL',
  payerTradeName: 'Café des Arts',
  offeredValueCents: 2_400,
  ...over,
});

async function render(orders: readonly PointageOfferedOrderView[], done = false) {
  const opened: unknown[] = [];
  let proposed = 0;
  TestBed.configureTestingModule({
    imports: [OfferedOrdersSection],
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => WRITER.includes(p) } },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (component: unknown) => {
            opened.push(component);
            return { closed: Promise.resolve(done ? 'proposed' : undefined) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(OfferedOrdersSection);
  fixture.componentRef.setInput('orders', orders);
  fixture.componentInstance.proposed.subscribe(() => {
    proposed += 1;
  });
  fixture.detectChanges();
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  return { page, opened, fixture, proposed: () => proposed };
}

describe('OfferedOrdersSection', () => {
  it('range l’offerte sous son client, marquée, avec sa valeur offerte', async () => {
    const { page } = await render([offered()]);

    expect(page.textContent).toContain('Café des Arts');
    expect(page.querySelector('[data-offered-order="off_1"]')?.textContent).toContain('Offerte');
    expect(page.textContent).toContain('24,00');
    expect(page.textContent).toContain('ni facturées ni pointées');
  });

  it('nomme le sous-compte qui l’a commandée', async () => {
    const { page } = await render([
      offered({ companyId: 'co_2', site: { tradeName: 'Le Kiosque', legalName: 'Kiosque SAS' } }),
    ]);

    expect(page.textContent).toContain('Sous-compte Le Kiosque');
  });

  it('« Revoir le bon remis », jamais l’annulation ; un succès se dit', async () => {
    const { page, opened, fixture, proposed } = await render([offered()], true);

    expect(page.querySelector('[data-propose-cancellation]')).toBeNull();
    expect(page.querySelector('[data-propose-correction]')).toBeNull();
    page.querySelector<HTMLButtonElement>('[data-propose-review="off_1"]')?.click();
    // Le panneau se charge à la demande : attendre son import.
    for (let tries = 0; tries < 80 && opened.length === 0; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await fixture.whenStable();

    expect(opened).toEqual([DeliveredReviewDialog]);
    expect(proposed()).toBe(1);
  });

  it('une proposition qui attend : plus aucun geste', async () => {
    const { page } = await render([offered({ gaps: ['proposal_pending'] })]);

    expect(page.querySelector('app-order-adjustment-gestures button')).toBeNull();
  });
});
