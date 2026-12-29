import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { AddActivityAccountPayload } from '@lfd/backoffice-contracts';

import { NotifyService } from '../../../notify.service';
import { parisDay } from '../manual-invoice-format';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ActivityAccountPanel } from './activity-account-panel';

/**
 * La date part d'aujourd'hui (heure de Paris), l'écran ne propose rien
 * d'antérieur ; une date refusée par le serveur s'affiche telle quelle.
 */

async function render(refuse: boolean) {
  const sent: { id: string; payload: AddActivityAccountPayload }[] = [];
  const closed: (boolean | undefined)[] = [];
  TestBed.configureTestingModule({
    imports: [ActivityAccountPanel],
    providers: [
      {
        provide: ManualInvoicingReferencesService,
        useValue: {
          addAccount: (id: string, payload: AddActivityAccountPayload) =>
            refuse
              ? Promise.reject(
                  new HttpErrorResponse({
                    status: 400,
                    error: { message: 'Une version de compte ne s’antidate pas.' },
                  }),
                )
              : Promise.resolve(void sent.push({ id, payload })),
        },
      },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: new FoldPanelRef<boolean>(1, (r) => closed.push(r)) },
    ],
  });
  const fixture = TestBed.createComponent(ActivityAccountPanel);
  fixture.componentRef.setInput('data', { activityId: 'act', activityName: 'BTOB - ventes PF' });
  await settle(fixture);
  fixture.debugElement.query(By.css('fold-number-input')).triggerEventHandler('valueChange', 20);
  fixture.debugElement.query(By.css('fold-input')).triggerEventHandler('valueChange', '706100');
  await settle(fixture);
  (fixture.nativeElement as HTMLElement)
    .querySelector<HTMLButtonElement>('[data-account-save]')
    ?.click();
  await settle(fixture);
  return { fixture, sent, closed };
}

async function settle(fixture: ComponentFixture<ActivityAccountPanel>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('ActivityAccountPanel', () => {
  it('ajoute la version, en vigueur aujourd’hui par défaut', async () => {
    const { fixture, sent, closed } = await render(false);
    const date = fixture.debugElement.query(By.css('fold-date')).componentInstance as {
      min: () => string | undefined;
    };
    // Le premier compte d’un taux peut remonter : le serveur juge la date.
    expect(date.min()).toBeUndefined();
    expect(sent).toEqual([
      {
        id: 'act',
        payload: { ratePercent: 20, account: '706100', effectiveFrom: parisDay(new Date()) },
      },
    ]);
    expect(closed).toEqual([true]);
  });

  it('affiche le refus du serveur tel quel', async () => {
    const { fixture, closed } = await render(true);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-account-error]')?.textContent,
    ).toContain('ne s’antidate pas');
    expect(closed).toEqual([]);
  });
});
