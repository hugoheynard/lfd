import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ActivityPanel } from './activity-panel';

/** Un nom, par intention ; un nom déjà pris est refusé par le serveur, dans le panneau. */

async function render(refuse: boolean) {
  const sent: { name: string; key: string }[] = [];
  const closed: (boolean | undefined)[] = [];
  TestBed.configureTestingModule({
    imports: [ActivityPanel],
    providers: [
      {
        provide: ManualInvoicingReferencesService,
        useValue: {
          createActivity: (payload: { name: string }, key: string) =>
            refuse
              ? Promise.reject(
                  new HttpErrorResponse({
                    status: 409,
                    error: { message: 'Ce nom est déjà pris.' },
                  }),
                )
              : Promise.resolve(void sent.push({ name: payload.name, key })),
        },
      },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: new FoldPanelRef<boolean>(1, (r) => closed.push(r)) },
    ],
  });
  const fixture = TestBed.createComponent(ActivityPanel);
  await settle(fixture);
  fixture.debugElement
    .query(By.css('fold-input'))
    .triggerEventHandler('valueChange', ' Événements ');
  await settle(fixture);
  (fixture.nativeElement as HTMLElement)
    .querySelector<HTMLButtonElement>('[data-activity-save]')
    ?.click();
  await settle(fixture);
  return { fixture, sent, closed };
}

async function settle(fixture: ComponentFixture<ActivityPanel>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('ActivityPanel', () => {
  it('ouvre l’activité sous une clé d’intention, puis ferme', async () => {
    const { sent, closed } = await render(false);
    expect(sent.map((call) => call.name)).toEqual(['Événements']);
    expect(sent[0]?.key).not.toBe('');
    expect(closed).toEqual([true]);
  });

  it('garde le refus du serveur', async () => {
    const { fixture, closed } = await render(true);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-activity-error]')?.textContent,
    ).toContain('Ce nom est déjà pris.');
    expect(closed).toEqual([]);
  });
});
