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
import { CustomerNudgeDelaysCard } from './customer-nudge-delays-card';

const WRITE: readonly StaffPermission[] = ['lfc_order_settings:read', 'lfc_order_settings:write'];

async function mount(permissions: readonly StaffPermission[]) {
  let served: OrderCutoffSettingsView = DEFAULT_ORDER_CUTOFF_SETTINGS;
  const open = vi.fn((_dialog: unknown, _config: { readonly data: unknown }) => ({
    closed: Promise.resolve(true),
  }));
  TestBed.configureTestingModule({
    imports: [CustomerNudgeDelaysCard],
    providers: [
      { provide: OrderCutoffSettingsService, useValue: { read: () => Promise.resolve(served) } },
      { provide: FoldPanelHostService, useValue: { open } },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(CustomerNudgeDelaysCard);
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

describe('CustomerNudgeDelaysCard', () => {
  it('dit la tolérance depuis le créneau et les relances depuis la tolérance', async () => {
    const { root } = await mount(['lfc_order_settings:read']);
    const row = (key: string): string =>
      root.querySelector(`[data-delay="${key}"]`)?.textContent ?? '';

    expect(row('lateToleranceMinutes')).toContain('15 min après la fin du créneau');
    expect(row('pickupReminderDelayMinutes')).toContain('Dès la fin de la tolérance');
    expect(row('delayWarningDelayMinutes')).toContain('Dès la fin de la tolérance');
    expect(root.querySelector('button')).toBeNull();
  });

  it('ouvre le dialogue du délai choisi, puis relit', async () => {
    const { root, open, serve, settle } = await mount(WRITE);
    serve({ lateToleranceMinutes: 20 });
    root.querySelector<HTMLButtonElement>('[data-delay="lateToleranceMinutes"] button')?.click();
    await settle();
    await settle();

    expect(open.mock.calls[0]?.[1]).toMatchObject({
      data: { key: 'lateToleranceMinutes', minutes: 15 },
    });
    expect(root.textContent).toContain('20 min après la fin du créneau');
  });
});
