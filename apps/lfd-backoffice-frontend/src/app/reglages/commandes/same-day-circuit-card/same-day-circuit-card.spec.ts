import { TestBed } from '@angular/core/testing';
import {
  DEFAULT_ORDER_CUTOFF_SETTINGS,
  type OrderCutoffSettingsView,
  type StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { SameDayCircuitCard } from './same-day-circuit-card';
import { SameDayDialog } from './same-day-dialog/same-day-dialog';
import { publicSameDayLabel } from './same-day-words';

/** **⑥ ⑦ sur « Qui commande »** : la carte dit le réglage servi, son dialogue le change. */
function mount(granted: readonly StaffPermission[], dialogResult?: OrderCutoffSettingsView) {
  const open = vi.fn(() => ({ closed: Promise.resolve(dialogResult) }));
  TestBed.configureTestingModule({
    imports: [SameDayCircuitCard],
    providers: [
      { provide: FoldPanelHostService, useValue: { open } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(SameDayCircuitCard);
  fixture.componentRef.setInput('settings', DEFAULT_ORDER_CUTOFF_SETTINGS);
  const saved: OrderCutoffSettingsView[] = [];
  fixture.componentInstance.saved.subscribe((view) => saved.push(view));
  fixture.detectChanges();
  return { fixture, open, saved, root: fixture.nativeElement as HTMLElement };
}

describe('SameDayCircuitCard', () => {
  it('dit chaque réglage servi', () => {
    const { root } = mount(['lfc_order_settings:read']);

    expect(root.querySelector('[data-same-day-public-row]')?.textContent).toContain('Non');
    expect(root.textContent).toContain('Refuser la commande');
    expect(root.textContent).toContain('30 minutes');
  });

  it('sans le droit d’écrire, se lit sans geste', () => {
    expect(mount(['lfc_order_settings:read']).root.querySelector('button')).toBeNull();
  });

  it('rend à la page le réglage que le dialogue a relu', async () => {
    const view = { ...DEFAULT_ORDER_CUTOFF_SETTINGS, shelfHoldMinutes: 15 };
    const { fixture, open, saved, root } = mount(['lfc_order_settings:write'], view);

    root.querySelector<HTMLButtonElement>('[data-edit-same-day]')?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(SameDayDialog, {
      data: { settings: DEFAULT_ORDER_CUTOFF_SETTINGS },
    });
    expect(saved).toEqual([view]);
  });
});

describe('publicSameDayLabel', () => {
  const open = { ...DEFAULT_ORDER_CUTOFF_SETTINGS, sameDayPublicAllowed: true };

  it('dit tout le catalogue, ou compte la sélection', () => {
    expect(publicSameDayLabel(open)).toBe('Oui, tout ce qu’ils peuvent commander');
    expect(
      publicSameDayLabel({
        ...open,
        sameDayPublicSelection: { operationKeys: ['galette-2027'], skus: ['a', 'b'] },
      }),
    ).toBe('Oui, une sélection : 1 opération et 2 articles');
    expect(
      publicSameDayLabel({ ...open, sameDayPublicSelection: { operationKeys: [], skus: ['a'] } }),
    ).toBe('Oui, une sélection : 1 article');
  });

  it('fermé aux particuliers, ne parle pas de la sélection gardée', () => {
    expect(
      publicSameDayLabel({
        ...open,
        sameDayPublicAllowed: false,
        sameDayPublicSelection: { operationKeys: [], skus: ['a'] },
      }),
    ).toBe('Non');
  });
});
