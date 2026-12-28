import { TestBed } from '@angular/core/testing';
import type {
  FolieEventLedgerSettings,
  SetFolieEventLedgerSettingsPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ledgerSettings, notifyDouble, refusal } from '../__tests__/fixtures';
import { LedgerService } from '../data/ledger.service';
import { LedgerSettingsPanel } from './ledger-settings-panel';

async function render(settings: FolieEventLedgerSettings | null, canWrite = true) {
  const setSettings = vi.fn(
    async (_id: string, _payload: SetFolieEventLedgerSettingsPayload) => undefined,
  );
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: LedgerService, useValue: { setSettings } },
    ],
  });
  const fixture = TestBed.createComponent(LedgerSettingsPanel);
  fixture.componentRef.setInput('data', {
    legalEntityId: 'le_1',
    companyName: 'Société le_1',
    settings,
    canWrite,
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const journal = () => root.querySelector<HTMLInputElement>('[data-journal-code] input');
  return { fixture, panel: fixture.componentInstance, root, journal, setSettings, close };
}

describe('LedgerSettingsPanel', () => {
  it('propose les comptes communs, et laisse le journal et les comptes par taux vides', async () => {
    const { panel, root } = await render(null);
    const values = [...root.querySelectorAll('input')].map(({ value }) => value);
    expect(values).toEqual(['', 'FEPART', 'FEPRO', '', '', '']);
    expect(panel.canSubmit()).toBe(false);
  });

  it('enregistre un taux saisi à la virgule', async () => {
    const { panel, setSettings, close } = await render(null);
    panel.set({ journalCode: ' BIL ' });
    panel.setRate(0, { rate: '5,5', salesAccount: '706055', vatAccount: '445755' });
    panel.addRate();
    await panel.submit();
    expect(setSettings).toHaveBeenCalledExactlyOnceWith('le_1', {
      journalCode: 'BIL',
      personAccount: 'FEPART',
      businessAccount: 'FEPRO',
      salesAccounts: [{ ratePercent: 5.5, account: '706055' }],
      vatAccounts: [{ ratePercent: 5.5, account: '445755' }],
    });
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('verrouille le code dès qu’un fichier existe, et dit pourquoi ; le reste se règle', async () => {
    const { panel, root, journal } = await render(ledgerSettings({ journalLocked: true }));
    expect(journal()?.readOnly).toBe(true);
    expect(root.textContent).toContain('Verrouillé : un fichier existe déjà');
    expect(panel.canSubmit()).toBe(false);
    panel.removeRate(0);
    expect(panel.canSubmit()).toBe(true);
    TestBed.resetTestingModule();
    expect((await render(ledgerSettings())).journal()?.readOnly).toBe(false);
  });

  it('sans le droit d’écrire, tout se lit et rien ne part', async () => {
    const { panel, root, setSettings } = await render(ledgerSettings(), false);
    expect([...root.querySelectorAll('input')].every(({ readOnly }) => readOnly)).toBe(true);
    expect(root.querySelector('[data-submit], [data-add-rate], [data-remove-rate]')).toBeNull();
    panel.set({ journalCode: 'AUTRE' });
    await panel.submit();
    expect(setSettings).not.toHaveBeenCalled();
  });

  it('un refus du serveur reste dans le panneau, la saisie avec', async () => {
    const { fixture, panel, root, setSettings, close } = await render(ledgerSettings());
    setSettings.mockRejectedValueOnce(refusal('Le journal « VE3 » est celui de La Folie Coffee.'));
    panel.set({ journalCode: 'VE3' });
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('« VE3 »');
    expect(panel.draft().journalCode).toBe('VE3');
    expect(close).not.toHaveBeenCalled();
  });
});
