import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ClosureBalanceView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { ClosureBalance } from './closure-balance';

const BALANCE: ClosureBalanceView = {
  totalCents: 150_000,
  invoiceCount: 3,
  forecastCents: 0,
  missingCents: 50_000,
  cases: [
    {
      name: 'in_collection',
      reason: null,
      amountCents: 100_000,
      invoiceCount: 2,
      clients: [{ companyId: 'c1', name: 'Chalet Arolle', amountCents: 100_000 }],
    },
    {
      name: 'not_collectable',
      reason: 'no_mandate',
      amountCents: 50_000,
      invoiceCount: 1,
      clients: [{ companyId: 'c2', name: 'Le Refuge', amountCents: 50_000 }],
    },
  ],
  retainedCents: 0,
  quotedCents: 0,
};

async function render(balance: ClosureBalanceView): Promise<HTMLElement> {
  TestBed.configureTestingModule({ imports: [ClosureBalance], providers: [provideRouter([])] });
  const fixture: ComponentFixture<ClosureBalance> = TestBed.createComponent(ClosureBalance);
  fixture.componentRef.setInput('balance', balance);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('le bilan d’une clôture', () => {
  it('sépare ce qui rentre de ce qui ne rentre pas, la raison et le client nommés', async () => {
    const card = await render(BALANCE);
    expect(card.querySelector('[data-balance-total]')?.textContent).toMatch(/1.500,00/);
    expect(card.querySelector('[data-balance-missing]')?.textContent).toMatch(/500,00/);
    expect(card.querySelector('[data-balance-group=in]')?.textContent).toContain('2 factures');
    const out = card.querySelector('[data-balance-group=out]');
    expect(out?.textContent).toContain('faire signer le mandat');
    expect(out?.querySelector('a')?.getAttribute('href')).toBe('/comptes-clients/c2/facturation');
    expect(card.querySelector('[data-balance-aside]')).toBeNull();
  });

  it('avant l’émission, se dit prévu ; les retenues restent hors du total', async () => {
    const card = await render({ ...BALANCE, forecastCents: 150_000, retainedCents: 7_000 });
    expect(card.textContent).toContain('Bilan prévu');
    expect(card.querySelector('[data-balance-forecast]')).not.toBeNull();
    expect(card.querySelector('[data-balance-aside]')?.textContent).toMatch(/70,00/);
  });
});
