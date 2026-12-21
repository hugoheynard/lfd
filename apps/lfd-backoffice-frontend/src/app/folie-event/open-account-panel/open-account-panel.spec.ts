import { TestBed } from '@angular/core/testing';
import type { OpenFolieEventBusinessLedgerAccountPayload } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { businessAccount, notifyDouble, refusal } from '../__tests__/fixtures';
import { LedgerService } from '../data/ledger.service';
import { OpenAccountPanel } from './open-account-panel';

async function render() {
  const openBusinessAccount = vi.fn(
    async (_id: string, _siren: string, _payload: OpenFolieEventBusinessLedgerAccountPayload) =>
      undefined,
  );
  const close = vi.fn();
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: LedgerService, useValue: { openBusinessAccount } },
    ],
  });
  const fixture = TestBed.createComponent(OpenAccountPanel);
  fixture.componentRef.setInput('data', {
    legalEntityId: 'le_1',
    account: businessAccount('552100554'),
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, openBusinessAccount, close, notify };
}

describe('OpenAccountPanel', () => {
  it('prévient que c’est définitif, et attend un code', async () => {
    const { panel, root, openBusinessAccount } = await render();
    expect(root.textContent).toContain('C’est définitif');
    expect(root.textContent).toContain('gardent leur compte');
    panel.code.set('  ');
    await panel.submit();
    expect(openBusinessAccount).not.toHaveBeenCalled();
  });

  it('ouvre le compte de la société, le code rogné, et ferme sur true', async () => {
    const { panel, openBusinessAccount, close, notify } = await render();
    panel.code.set(' CLUB ');
    await Promise.all([panel.submit(), panel.submit()]);
    expect(openBusinessAccount).toHaveBeenCalledExactlyOnceWith('le_1', '552100554', {
      code: 'CLUB',
    });
    expect(notify.success).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('garde le refus du serveur dans le panneau, la saisie avec', async () => {
    const { fixture, panel, root, openBusinessAccount, close } = await render();
    openBusinessAccount.mockRejectedValueOnce(refusal('Ce compte est déjà celui d’une autre.'));
    panel.code.set('CLUB');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('déjà celui d’une autre');
    expect(panel.code()).toBe('CLUB');
    expect(close).not.toHaveBeenCalled();
  });
});
