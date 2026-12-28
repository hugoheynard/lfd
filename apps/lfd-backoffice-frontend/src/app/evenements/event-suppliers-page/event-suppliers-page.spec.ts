import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { EventSupplierView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import type { EventSupplierPanelData } from '../event-supplier-panel/event-supplier-panel';
import { EventSuppliersService } from '../event-suppliers.service';
import { EventSuppliersPage } from './event-suppliers-page';

const LFC: EventSupplierView = {
  id: 'lfc',
  name: 'LFC',
  kind: 'workshop',
  account: null,
  archivedAt: null,
};
const OLD: EventSupplierView = {
  ...LFC,
  id: 'old',
  name: 'Ancienne cuisine',
  kind: 'external',
  archivedAt: '2026-12-01T10:00:00.000Z',
};

async function render(
  list: () => Promise<readonly EventSupplierView[]>,
  granted: readonly StaffPermission[] = ['events:read', 'events:write'],
) {
  const calls: string[] = [];
  const opened: EventSupplierPanelData[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: NotifyService,
        useValue: { success: () => {}, refused: () => {}, error: () => {} },
      },
      {
        provide: EventSuppliersService,
        useValue: {
          list: () => {
            calls.push('list');
            return list();
          },
          archive: async (id: string) => {
            calls.push(`archive:${id}`);
          },
          restore: async (id: string) => {
            calls.push(`restore:${id}`);
          },
        } satisfies Pick<EventSuppliersService, 'list' | 'archive' | 'restore'>,
      },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (_panel: unknown, config: { data: EventSupplierPanelData }) => {
            opened.push(config.data);
            return { closed: Promise.resolve(true) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(EventSuppliersPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement, calls, opened };
}

describe('EventSuppliersPage', () => {
  it('ajoute, archive et rétablit, en relisant la liste à chaque fois', async () => {
    const view = await render(async () => [LFC, OLD]);
    expect(view.root.querySelector('[data-account-missing]')).not.toBeNull();
    view.root.querySelector<HTMLElement>('[data-supplier-add]')?.click();
    await view.fixture.whenStable();
    expect(view.opened).toEqual([{ supplier: null, hasWorkshop: true }]);
    view.fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed');
    await view.fixture.whenStable();
    view.fixture.detectChanges();
    view.root.querySelector<HTMLElement>('[data-supplier-restore]')?.click();
    await view.fixture.whenStable();
    expect(view.calls).toEqual(['list', 'list', 'archive:lfc', 'list', 'restore:old', 'list']);
  });

  it('en lecture seule, montre la liste sans aucun geste', async () => {
    const { root } = await render(async () => [LFC], ['events:read']);
    expect(root.textContent).toContain('À choisir avant la première commande');
    expect(root.querySelector('button')).toBeNull();
  });

  it('une panne ne passe pas pour une liste vide', async () => {
    const { root } = await render(() => Promise.reject(new Error('panne')));
    expect(root.textContent).toContain('Impossible de charger les fournisseurs');
    expect(root.textContent).not.toContain('Aucun fournisseur');
  });
});
