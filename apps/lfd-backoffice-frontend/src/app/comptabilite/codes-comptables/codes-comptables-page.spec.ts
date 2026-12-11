import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { AssignLedgerAccountsPayload, LedgerAccountsView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { LedgerAccountsService } from '../ledger-accounts.service';
import { CodesComptablesPage } from './codes-comptables-page';

const VIEW: LedgerAccountsView = {
  pending: [
    {
      payerCompanyId: 'co_1',
      reference: 'C-9P2X4B',
      legalName: 'La Folie Douce SAS',
      siren: '552100554',
      proposedCode: 'C-LAFOLIEDOUCE',
    },
    {
      payerCompanyId: 'co_2',
      reference: null,
      legalName: '東京',
      siren: '',
      proposedCode: null,
    },
  ],
  assigned: [
    {
      payerCompanyId: 'co_3',
      reference: 'C-7K2M9P',
      legalName: 'Le Chalet',
      siren: '732829320',
      code: 'C-LECHALET',
    },
  ],
};

async function render(
  canWrite: boolean,
  sent: AssignLedgerAccountsPayload[] = [],
  view: LedgerAccountsView = VIEW,
): Promise<ComponentFixture<CodesComptablesPage>> {
  TestBed.configureTestingModule({
    imports: [CodesComptablesPage],
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: () => canWrite } },
      {
        provide: LedgerAccountsService,
        useValue: {
          list: () => Promise.resolve(view),
          assign: (payload: AssignLedgerAccountsPayload) => {
            sent.push(payload);
            return Promise.resolve();
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(CodesComptablesPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function element<T extends HTMLElement>(
  fixture: ComponentFixture<CodesComptablesPage>,
  selector: string,
): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
}

async function type(fixture: ComponentFixture<CodesComptablesPage>, value: string): Promise<void> {
  const field = element<HTMLInputElement>(fixture, 'fold-input input');
  if (field === null) throw new Error('champ absent');
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('CodesComptablesPage', () => {
  it('ne fige les codes qu’après confirmation, et laisse la ligne sans code à plus tard', async () => {
    const sent: AssignLedgerAccountsPayload[] = [];
    const fixture = await render(true, sent);

    element(fixture, '[data-ledger-accounts-assign]')?.click();
    fixture.detectChanges();
    expect(sent).toEqual([]);

    element(fixture, '[data-ledger-accounts-confirm]')?.click();
    await fixture.whenStable();
    expect(sent).toEqual([{ accounts: [{ payerCompanyId: 'co_1', code: 'C-LAFOLIEDOUCE' }] }]);
  });

  it('retient la validation pour un code mal formé ou déjà figé', async () => {
    const fixture = await render(true);
    const button = (): boolean | undefined =>
      element<HTMLButtonElement>(fixture, '[data-ledger-accounts-assign]')?.disabled;
    expect(button()).toBe(false);

    await type(fixture, 'C-LA FOLIE');
    expect(button()).toBe(true);

    await type(fixture, 'C-LECHALET');
    expect(button()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('déjà celui d’un autre client');
  });

  it('avertit d’un même SIREN sur la ligne puis à la confirmation, sans retenir la validation', async () => {
    const sent: AssignLedgerAccountsPayload[] = [];
    const sameSiren = VIEW.pending.map((row) => ({ ...row, siren: '732829320' })).slice(0, 1);
    const fixture = await render(true, sent, { ...VIEW, pending: sameSiren });

    expect(element(fixture, '[data-ledger-account-warning]')?.textContent).toContain('C-LECHALET');
    element(fixture, '[data-ledger-accounts-assign]')?.click();
    fixture.detectChanges();
    expect(element(fixture, '[data-ledger-accounts-to-check]')?.textContent).toContain('1');

    element(fixture, '[data-ledger-accounts-confirm]')?.click();
    await fixture.whenStable();
    expect(sent).toHaveLength(1);
  });

  it('sans le droit d’écriture : la liste se lit, aucun champ ni bouton', async () => {
    const fixture = await render(false);

    expect(fixture.nativeElement.textContent).toContain('C-LAFOLIEDOUCE');
    expect(element(fixture, 'fold-input')).toBeNull();
    expect(element(fixture, '[data-ledger-accounts-assign]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("droit d'écriture");
  });
});
