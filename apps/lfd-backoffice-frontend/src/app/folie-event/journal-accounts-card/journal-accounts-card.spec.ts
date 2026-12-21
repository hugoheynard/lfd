import { TestBed } from '@angular/core/testing';
import type { FolieEventBusinessLedgerAccountView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { businessAccount } from '../__tests__/fixtures';
import { JournalAccountsCard } from './journal-accounts-card';

const OPENED = businessAccount('111111111', 'CLUB');
const COMMON = businessAccount('222222222');

async function render(
  accounts: readonly FolieEventBusinessLedgerAccountView[],
  {
    commonAccount = 'FEPRO',
    canWrite = true,
  }: { commonAccount?: string | null; canWrite?: boolean },
) {
  const fixture = TestBed.createComponent(JournalAccountsCard);
  fixture.componentRef.setInput('accounts', accounts);
  fixture.componentRef.setInput('commonAccount', commonAccount);
  fixture.componentRef.setInput('canWrite', canWrite);
  const openAccount = vi.fn();
  fixture.componentInstance.openAccount.subscribe(openAccount);
  await fixture.whenStable();
  return { root: fixture.nativeElement as HTMLElement, openAccount };
}

describe('JournalAccountsCard', () => {
  it('montre le compte à elle ou le compte commun réglé ; seul le second s’ouvre', async () => {
    const { root, openAccount } = await render([OPENED, COMMON], { commonAccount: 'SOCIETES' });
    expect(root.textContent).toContain('CLUB');
    expect(root.textContent).toContain('SOCIETES (compte commun)');
    expect(root.querySelector('[data-open-account="111111111"]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-open-account="222222222"]')?.click();
    expect(openAccount).toHaveBeenCalledExactlyOnceWith(COMMON);
  });

  it('sans réglages, n’invente pas de compte commun ; sans droit, n’ouvre rien', async () => {
    const { root } = await render([COMMON], { commonAccount: null, canWrite: false });
    expect(root.textContent).toContain('Compte commun, à régler');
    expect(root.querySelector('[data-open-account]')).toBeNull();
  });

  it('sans société cliente, le dit', async () => {
    const { root } = await render([], {});
    expect(root.textContent).toContain('Aucune société cliente');
  });
});
