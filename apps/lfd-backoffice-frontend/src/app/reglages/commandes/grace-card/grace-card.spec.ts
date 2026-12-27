import { TestBed } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import type { OrderCutoffView } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { GraceCard } from './grace-card';

const RULE: OrderCutoffView = {
  id: 'cut_1',
  pickupAddressId: null,
  pickupLabel: null,
  weekday: null,
  daysBefore: 1,
  time: '18:00',
  graceMinutes: 45,
};

function mount(rule: OrderCutoffView | null, permissions: readonly StaffPermission[] = []) {
  TestBed.configureTestingModule({
    imports: [GraceCard],
    providers: [
      {
        provide: FoldPanelHostService,
        useValue: { open: () => ({ closed: Promise.resolve(true) }) },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(GraceCard);
  fixture.componentRef.setInput('rule', rule);
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('GraceCard', () => {
  it('dit la durée et la fin de la fenêtre, sans geste en lecture', () => {
    const { root } = mount(RULE);

    expect(root.textContent).toContain('45 minutes');
    expect(root.textContent).toContain('la veille à 18:45');
    expect(root.querySelector('button')).toBeNull();
  });

  it('dit que l’heure générale n’est pas posée, sans rien proposer', () => {
    const { root } = mount(null, ['lfc_order_settings:write']);

    expect(root.textContent).toContain('pas posée');
    expect(root.querySelector('button')).toBeNull();
  });

  it('prévient la page une fois la durée enregistrée', async () => {
    const { fixture, root } = mount(RULE, ['lfc_order_settings:write']);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    root.querySelector<HTMLButtonElement>('[data-edit-grace]')?.click();
    await fixture.whenStable();

    expect(changed).toHaveBeenCalledOnce();
  });
});
