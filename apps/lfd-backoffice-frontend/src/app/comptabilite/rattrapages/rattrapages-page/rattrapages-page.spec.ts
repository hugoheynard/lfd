import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { RattrapagesPage } from './rattrapages-page';

/** La page porte son titre et ouvre sur l'onglet « À constater », qui lit sa liste. */
describe('RattrapagesPage', () => {
  it('ouvre sur l’onglet « À constater »', async () => {
    TestBed.configureTestingModule({
      imports: [RattrapagesPage],
      providers: [
        provideRouter([]),
        {
          provide: AccountingAdjustmentsService,
          useValue: {
            unconfirmedDeliveries: () => Promise.resolve({ before: '2026-11-29', orders: [] }),
          },
        },
        {
          provide: PermissionsStore,
          useValue: {
            can: (p: StaffPermission) => p === 'b2b_accounting_adjustments:read',
          },
        },
        { provide: NotifyService, useValue: { success: () => undefined } },
        { provide: FoldPanelHostService, useValue: { open: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(RattrapagesPage);
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('Rattrapages');
    expect(page.textContent).toContain('À constater');
    expect(page.textContent).toContain('Aucun bon à constater');
  });
});
