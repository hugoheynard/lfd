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
import { LedgerService } from '../data/ledger.service';
import { JournalPage } from './journal-page';

async function render(url: string, list: () => Promise<readonly FolieEventLedgerEntityView[]>) {
  const entities = vi.fn(list);
  const settings = vi.fn(async (_id: string) => ledgerSettings());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'journal', component: JournalPage }], withComponentInputBinding()),
      permissions('folie_event_fiscal:read'),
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
  return { root, entities, settings, listbox, redraw };
}

const TWO = async () => [ledgerEntity('le_1'), ledgerEntity('le_2')];

describe('JournalPage', () => {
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
