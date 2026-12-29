import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ManualInvoiceLedger } from './manual-invoice-ledger';

async function render(
  classify: (...args: unknown[]) => Promise<void>,
  activityId = 'unclassified',
) {
  TestBed.configureTestingModule({
    imports: [ManualInvoiceLedger],
    providers: [
      { provide: ManualInvoicesService, useValue: { classify } },
      {
        provide: ManualInvoicingReferencesService,
        useValue: { activities: () => Promise.resolve({ activities: [] }) },
      },
      { provide: NotifyService, useValue: { success: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(ManualInvoiceLedger);
  fixture.componentRef.setInput('invoice', {
    id: 'inv1',
    number: 'FA-1',
    activity: { id: activityId, name: activityId },
  });
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => (changed += 1));
  fixture.detectChanges();
  const choose = async (activityId: string): Promise<void> => {
    fixture.debugElement
      .query(By.css('[data-ledger-choice]'))
      .triggerEventHandler('valueChange', activityId);
    fixture.detectChanges();
    host().querySelector<HTMLButtonElement>('[data-ledger-save]')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  return { host, choose, changes: () => changed };
}

describe('ManualInvoiceLedger', () => {
  it('n’offre d’enregistrer qu’un choix différent, puis le transmet', async () => {
    const calls: unknown[][] = [];
    const page = await render((...args) => {
      calls.push(args);
      return Promise.resolve();
    });
    expect(page.host().querySelector('[data-ledger-save]')).toBeNull();
    await page.choose('outside-ledger');
    expect(calls[0]?.slice(0, 2)).toEqual(['inv1', 'outside-ledger']);
    expect(page.changes()).toBe(1);
  });

  it('montre le refus du serveur tel qu’il le dit', async () => {
    const page = await render(() =>
      Promise.reject(
        new HttpErrorResponse({
          status: 409,
          error: { message: 'Déjà dans un fichier d’export.' },
        }),
      ),
    );
    await page.choose('outside-ledger');
    expect(page.host().querySelector('[data-ledger-error]')?.textContent).toContain(
      'Déjà dans un fichier',
    );
    expect(page.changes()).toBe(0);
  });

  /** Transmise au cabinet à part, puis exportée, la vente compterait deux fois. */
  it('fait confirmer le retour d’une facture hors circuits', async () => {
    const calls: unknown[][] = [];
    const page = await render((...args) => {
      calls.push(args);
      return Promise.resolve();
    }, 'outside-ledger');
    await page.choose('btob-sales-pf');
    expect(calls).toEqual([]);
    expect(page.host().querySelector('[data-ledger-return]')).not.toBeNull();
  });
});
