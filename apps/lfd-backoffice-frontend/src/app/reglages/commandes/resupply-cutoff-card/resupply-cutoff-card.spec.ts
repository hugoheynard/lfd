import { TestBed } from '@angular/core/testing';
import {
  DEFAULT_ORDER_CUTOFF_SETTINGS,
  type OrderCutoffSettingsView,
  type StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { OrderCutoffSettingsService } from '../order-cutoff-settings.service';
import { ResupplyCutoffCard } from './resupply-cutoff-card';

const WRITE: readonly StaffPermission[] = ['lfc_order_settings:read', 'lfc_order_settings:write'];

async function mount(permissions: readonly StaffPermission[]) {
  let served: OrderCutoffSettingsView = DEFAULT_ORDER_CUTOFF_SETTINGS;
  const open = vi.fn((_dialog: unknown, _config: { readonly data: unknown }) => ({
    closed: Promise.resolve(true),
  }));
  TestBed.configureTestingModule({
    imports: [ResupplyCutoffCard],
    providers: [
      { provide: OrderCutoffSettingsService, useValue: { read: () => Promise.resolve(served) } },
      { provide: FoldPanelHostService, useValue: { open } },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(ResupplyCutoffCard);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const serve = (patch: Partial<OrderCutoffSettingsView>): void => {
    served = { ...served, ...patch };
  };
  return { root: fixture.nativeElement as HTMLElement, open, serve, settle };
}

describe('ResupplyCutoffCard', () => {
  it('dit l’heure et qu’elle vise « Pour demain » seulement, sans geste en lecture', async () => {
    const { root } = await mount(['lfc_order_settings:read']);

    expect(root.textContent).toContain('La veille à 20:00');
    expect(root.textContent).toContain('« Pour demain »');
    expect(root.textContent).toContain('« Au plus tôt » n');
    expect(root.querySelector('button')).toBeNull();
  });

  it('ouvre le dialogue sur l’heure en vigueur, puis relit', async () => {
    const { root, open, serve, settle } = await mount(WRITE);
    serve({ resupplyCutoffTime: '21:30' });
    root.querySelector<HTMLButtonElement>('[data-resupply-cutoff-edit]')?.click();
    await settle();
    await settle();

    expect(open.mock.calls[0]?.[1]).toEqual({ data: { time: '20:00' } });
    expect(root.textContent).toContain('La veille à 21:30');
  });
});
