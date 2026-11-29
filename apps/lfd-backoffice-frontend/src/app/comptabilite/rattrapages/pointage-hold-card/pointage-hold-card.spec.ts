import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { PointageHoldView, StaffPermission } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { PointageHoldCard } from './pointage-hold-card';

/**
 * Ce que ces cas tiennent : la case dit l'état servi et la mise en service ;
 * la cocher pose le réglage puis le relit ; un refus remet la case et se dit ;
 * sans `b2b_accounting:write`, elle se lit sans se changer.
 *
 * Des instants seulement affichés : aucun n'est comparé à l'horloge.
 */

const ON: PointageHoldView = { holds: true, enabledFrom: '2026-11-29T10:00:00.000Z' };
const OFF: PointageHoldView = { holds: false, enabledFrom: null };

interface Setup {
  readonly served: PointageHoldView | 'fail';
  readonly permissions: readonly StaffPermission[];
  readonly refuse?: string;
}

async function render(setup: Setup) {
  const sent: boolean[] = [];
  let current = setup.served;
  TestBed.configureTestingModule({
    imports: [PointageHoldCard],
    providers: [
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          pointageHold: () =>
            current === 'fail' ? Promise.reject(new Error('down')) : Promise.resolve(current),
          setPointageHold: (holds: boolean) => {
            sent.push(holds);
            if (setup.refuse !== undefined) {
              return Promise.reject(
                new HttpErrorResponse({ status: 409, error: { code: 'x', message: setup.refuse } }),
              );
            }
            current = holds ? ON : OFF;
            return Promise.resolve();
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => setup.permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(PointageHoldCard);
  await fixture.whenStable();
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const toggle = async (): Promise<void> => {
    page.querySelector<HTMLInputElement>('[data-pointage-hold-switch] input')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const box = (): HTMLInputElement | null =>
    page.querySelector<HTMLInputElement>('[data-pointage-hold-switch] input');
  let changes = 0;
  fixture.componentInstance.changed.subscribe(() => (changes += 1));
  return { page, sent, toggle, box, changes: () => changes };
}

describe('PointageHoldCard', () => {
  it('dit l’état servi et sa mise en service', async () => {
    const { page, box } = await render({ served: ON, permissions: ['b2b_accounting:read'] });

    expect(box()?.checked).toBe(true);
    expect(page.textContent).toContain('depuis le 29 novembre 2026');
    expect(page.textContent).toContain('seuls les bons soldés à partir de ce jour');
  });

  it('éteint, dit que rien n’est retenu', async () => {
    const { page, box } = await render({ served: OFF, permissions: ['b2b_accounting:read'] });

    expect(box()?.checked).toBe(false);
    expect(page.textContent).toContain('aucune facture n’est retenue faute de pointage');
  });

  it('allumer pose le réglage, puis le relit', async () => {
    const { page, sent, toggle, box } = await render({
      served: OFF,
      permissions: ['b2b_accounting:read', 'b2b_accounting:write'],
    });

    await toggle();

    expect(sent).toEqual([true]);
    expect(box()?.checked).toBe(true);
    expect(page.textContent).toContain('depuis le 29 novembre 2026');
  });

  it('un réglage changé le dit à l’hôte, un refus non', async () => {
    const done = await render({
      served: OFF,
      permissions: ['b2b_accounting:read', 'b2b_accounting:write'],
    });
    await done.toggle();
    expect(done.changes()).toBe(1);
    TestBed.resetTestingModule();

    const refused = await render({
      served: ON,
      permissions: ['b2b_accounting:read', 'b2b_accounting:write'],
      refuse: 'Non.',
    });
    await refused.toggle();
    expect(refused.changes()).toBe(0);
  });

  it('un refus remet la case à l’état servi, et se dit', async () => {
    const { page, sent, toggle, box } = await render({
      served: ON,
      permissions: ['b2b_accounting:read', 'b2b_accounting:write'],
      refuse: 'Le réglage a changé entre-temps.',
    });

    await toggle();

    expect(sent).toEqual([false]);
    expect(box()?.checked).toBe(true);
    expect(page.querySelector('[data-pointage-hold-refusal]')?.textContent).toContain(
      'Le réglage a changé entre-temps.',
    );
  });

  it('sans le droit d’écrire, la case se lit sans se changer', async () => {
    const { box } = await render({ served: ON, permissions: ['b2b_accounting:read'] });

    expect(box()?.disabled).toBe(true);
  });

  it('une lecture refusée se dit, avec « Réessayer »', async () => {
    const { page } = await render({ served: 'fail', permissions: ['b2b_accounting:read'] });

    expect(page.querySelector('[data-pointage-hold-failed]')?.textContent).toContain(
      'Le réglage du pointage est illisible.',
    );
  });
});
