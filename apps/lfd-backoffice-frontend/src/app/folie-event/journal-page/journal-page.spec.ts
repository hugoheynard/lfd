import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { FolieEventLedgerEntityView } from '@lfd/backoffice-contracts';
import { FoldListboxComponent } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import {
  ledgerEntity,
  ledgerSettings,
  notifyDouble,
  permissions,
  refusal,
  settle,
} from '../__tests__/fixtures';
import { companyTotal } from '../__tests__/dashboard-fixtures';
import { DashboardService } from '../data/dashboard.service';
import { LedgerService } from '../data/ledger.service';
import { JournalPage } from './journal-page';

async function render(
  url: string,
  list: () => Promise<readonly FolieEventLedgerEntityView[]>,
  rights: Parameters<typeof permissions> = ['folie_event_fiscal:read'],
) {
  const totals = vi.fn(async () => [
    companyTotal({ toRefundCents: 3_000 }),
    companyTotal({
      legalEntityId: 'le_2',
      refundedByHand: { purchases: 2, collectedCents: 9_000 },
    }),
  ]);
  const entities = vi.fn(list);
  const settings = vi.fn(async (_id: string) => ledgerSettings());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'journal', component: JournalPage }], withComponentInputBinding()),
      permissions(...rights),
      { provide: DashboardService, useValue: { totals } },
      notifyDouble().provider,
      {
        provide: LedgerService,
        useValue: { entities, settings, businessAccounts: async () => [] },
      },
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const redraw = async () => {
    await settle();
    await harness.fixture.whenStable();
  };
  await redraw();
  const root = harness.fixture.nativeElement as HTMLElement;
  const listbox = () => harness.fixture.debugElement.query(By.directive(FoldListboxComponent));
  return { root, entities, settings, listbox, redraw, totals };
}

const TWO = async () => [ledgerEntity('le_1'), ledgerEntity('le_2')];

describe('JournalPage', () => {
  it('montre le total de la seule société regardée, lu une fois', async () => {
    const { root, listbox, redraw, totals } = await render('/journal', TWO, [
      'folie_event_fiscal:read',
      'folie_event_programme:read',
    ]);
    const shown = () =>
      [...root.querySelectorAll('[data-company]')].map((held) => held.getAttribute('data-company'));
    expect(shown()).toEqual(['le_1']);
    expect(root.querySelector('[data-to-refund]')).not.toBeNull();
    listbox().triggerEventHandler('selectionChange', 'le_2');
    await redraw();
    expect(shown()).toEqual(['le_2']);
    expect(root.querySelector('[data-by-hand]')?.textContent).toContain('2 commandes');
    expect(totals).toHaveBeenCalledOnce();
  });

  it('sans le droit sur le programme, le journal s’ouvre sans total', async () => {
    const { root, totals } = await render('/journal', TWO);
    expect(totals).not.toHaveBeenCalled();
    expect(root.querySelector('app-fe-ticketing-total-card')).toBeNull();
    expect(root.querySelector('[data-settings-title]')).not.toBeNull();
  });

  it('montre la société de l’adresse, et y écrit celle qu’on choisit', async () => {
    const { root, settings, listbox, redraw } = await render('/journal?societe=le_2', TWO);
    expect(settings).toHaveBeenCalledExactlyOnceWith('le_2');
    expect(root.querySelector('[data-settings-title]')?.textContent).toContain('Société le_2');
    listbox().triggerEventHandler('selectionChange', 'le_1');
    await redraw();
    expect(TestBed.inject(Router).url).toBe('/journal?societe=le_1');
    expect(settings).toHaveBeenLastCalledWith('le_1');
    expect(root.querySelector('[data-settings-title]')?.textContent).toContain('Société le_1');
  });

  it('une seule société se montre sans sélecteur', async () => {
    const { root, listbox } = await render('/journal', async () => [ledgerEntity('le_1')]);
    expect(listbox()).toBeNull();
    expect(root.textContent).toContain('Société le_1');
  });

  it('sans société gérée, le dit', async () => {
    const { root } = await render('/journal', async () => []);
    expect(root.textContent).toContain('Vous ne gérez aucune société');
  });

  it('un échec se dit dans les mots du serveur, et se réessaie', async () => {
    const list = vi.fn(TWO).mockRejectedValueOnce(refusal('Base en maintenance.'));
    const { root, redraw } = await render('/journal', list);
    expect(root.textContent).toContain('Base en maintenance.');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.textContent).toContain('Société le_1');
  });
});
