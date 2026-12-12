import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { AccountingActivitiesView, StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ActivitiesPage } from './activities-page';

/** Les quatre états ; les versions par taux ; les gestes sous `company_finance:write`. */

const VIEW: AccountingActivitiesView = {
  activities: [
    {
      id: 'btob-sales-pf',
      name: 'BTOB - ventes PF',
      accounts: [
        { ratePercent: 5.5, effectiveFrom: '2000-01-01', account: '701100' },
        { ratePercent: 20, effectiveFrom: '2000-01-01', account: '701200' },
      ],
    },
    { id: 'ev', name: 'Événements', accounts: [] },
  ],
};

async function render(
  answer: () => Promise<AccountingActivitiesView>,
  granted: readonly StaffPermission[],
  opened: unknown[] = [],
): Promise<ComponentFixture<ActivitiesPage>> {
  TestBed.configureTestingModule({
    imports: [ActivitiesPage],
    providers: [
      { provide: ManualInvoicingReferencesService, useValue: { activities: answer } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (_c: unknown, config?: { data?: unknown }) => {
            opened.push(config?.data);
            return { closed: Promise.resolve(false) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ActivitiesPage);
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<ActivitiesPage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

function button(
  fixture: ComponentFixture<ActivitiesPage>,
  label: string,
): HTMLButtonElement | undefined {
  return Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
  ).find((b) => b.textContent?.trim() === label);
}

describe('ActivitiesPage', () => {
  it('montre chaque activité et ses comptes, et dit celle qui n’en a pas', async () => {
    const fixture = await render(() => Promise.resolve(VIEW), ['company_finance:read']);
    expect(text(fixture)).toContain('701200');
    expect(text(fixture)).toContain('Aucun compte');
    expect(button(fixture, 'Ajouter une version')).toBeUndefined();
    expect(button(fixture, 'Nouvelle activité')).toBeUndefined();
  });

  it('ouvre l’ajout d’une version sur son activité', async () => {
    const opened: unknown[] = [];
    const fixture = await render(
      () => Promise.resolve(VIEW),
      ['company_finance:read', 'company_finance:write'],
      opened,
    );
    button(fixture, 'Ajouter une version')?.click();
    await fixture.whenStable();
    expect(opened).toEqual([{ activityId: 'btob-sales-pf', activityName: 'BTOB - ventes PF' }]);
  });

  it('dit le vide et l’erreur', async () => {
    const empty = await render(() => Promise.resolve({ activities: [] }), ['company_finance:read']);
    expect(text(empty)).toContain('Aucune activité');

    TestBed.resetTestingModule();
    const broken = await render(
      () => Promise.reject(new HttpErrorResponse({ status: 500 })),
      ['company_finance:read'],
    );
    expect(text(broken)).toContain('Impossible de lire les activités');
  });
});
