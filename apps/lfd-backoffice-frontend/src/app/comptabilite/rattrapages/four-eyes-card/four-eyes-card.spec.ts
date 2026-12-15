import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { AdjustmentFourEyesView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { FourEyesCard } from './four-eyes-card';

/**
 * Ce que ces cas tiennent : la case dit l'état servi et son effet ; la
 * changer pose le réglage puis le relit ; le refus « les deux éteints » remet
 * la case et se dit tel quel ; sans `b2b_accounting:write`, elle se lit.
 */

const ON: AdjustmentFourEyesView = { enabled: true };
const OFF: AdjustmentFourEyesView = { enabled: false };
const BOTH_OFF =
  'Le pointage ne retient pas la facture : sans validation à deux, une correction partirait en facture sans qu’une autre personne l’ait vue. Allumez d’abord le pointage.';

interface Setup {
  readonly served: AdjustmentFourEyesView | 'fail';
  readonly permissions: readonly StaffPermission[];
  readonly refuse?: string;
}

async function render(setup: Setup) {
  const sent: boolean[] = [];
  let current = setup.served;
  TestBed.configureTestingModule({
    imports: [FourEyesCard],
    providers: [
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          adjustmentFourEyes: () =>
            current === 'fail' ? Promise.reject(new Error('down')) : Promise.resolve(current),
          setAdjustmentFourEyes: (enabled: boolean) => {
            sent.push(enabled);
            if (setup.refuse !== undefined) {
              return Promise.reject(
                new HttpErrorResponse({ status: 409, error: { code: 'x', message: setup.refuse } }),
              );
            }
            current = enabled ? ON : OFF;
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
  const fixture = TestBed.createComponent(FourEyesCard);
  await fixture.whenStable();
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const box = (): HTMLInputElement | null =>
    page.querySelector<HTMLInputElement>('[data-four-eyes-switch] input');
  const toggle = async (): Promise<void> => {
    box()?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { page, sent, toggle, box };
}

const WRITER: readonly StaffPermission[] = ['b2b_accounting:read', 'b2b_accounting:write'];

describe('FourEyesCard', () => {
  it('allumée, dit qu’une correction attend une autre personne', async () => {
    const { page, box } = await render({ served: ON, permissions: ['b2b_accounting:read'] });

    expect(box()?.checked).toBe(true);
    expect(page.textContent).toContain('Une correction d’argent attend une autre personne.');
  });

  it('éteinte, dit qu’une correction s’applique et que le pointage la relit', async () => {
    const { page, box } = await render({ served: OFF, permissions: ['b2b_accounting:read'] });

    expect(box()?.checked).toBe(false);
    expect(page.textContent).toContain('s’applique tout de suite ; la validation finale la relit');
  });

  it('éteindre pose le réglage, puis le relit', async () => {
    const { sent, toggle, box } = await render({ served: ON, permissions: WRITER });

    await toggle();

    expect(sent).toEqual([false]);
    expect(box()?.checked).toBe(false);
  });

  it('le refus « les deux éteints » remet la case et se dit tel quel', async () => {
    const { page, sent, toggle, box } = await render({
      served: ON,
      permissions: WRITER,
      refuse: BOTH_OFF,
    });

    await toggle();

    expect(sent).toEqual([false]);
    expect(box()?.checked).toBe(true);
    expect(page.querySelector('[data-four-eyes-refusal]')?.textContent).toContain(BOTH_OFF);
  });

  it('sans le droit d’écrire, la case se lit sans se changer', async () => {
    const { box } = await render({ served: ON, permissions: ['b2b_accounting:read'] });

    expect(box()?.disabled).toBe(true);
  });

  it('une lecture refusée se dit, avec « Réessayer »', async () => {
    const { page } = await render({ served: 'fail', permissions: ['b2b_accounting:read'] });

    expect(page.querySelector('[data-four-eyes-failed]')?.textContent).toContain(
      'Le réglage de la validation à quatre yeux est illisible.',
    );
  });
});
