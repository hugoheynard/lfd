import { TestBed } from '@angular/core/testing';
import type { OrderOpeningExemptionView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { OrderOpeningExemptionsService } from '../order-opening-exemptions.service';
import { OrderOpeningExemptionsCard } from './order-opening-exemptions-card';

const PAUL: OrderOpeningExemptionView = {
  id: 'ex_1',
  kind: 'company',
  companyId: 'c1',
  label: 'Chez Paul',
  grantedAt: '2026-10-26T08:00:00.000Z',
  grantedBy: 'Colette Martin',
};

/** **③ les exemptions** : la carte les liste, en ajoute et en retire ; la page relit. */
function mount(exemptions: readonly OrderOpeningExemptionView[], canWrite = true) {
  const withdraw = vi.fn((_id: string) => Promise.resolve());
  const error = vi.fn();
  const open = vi.fn(() => ({ closed: Promise.resolve(true) }));
  TestBed.configureTestingModule({
    imports: [OrderOpeningExemptionsCard],
    providers: [
      { provide: OrderOpeningExemptionsService, useValue: { withdraw } },
      { provide: NotifyService, useValue: { success: () => undefined, error } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(OrderOpeningExemptionsCard);
  fixture.componentRef.setInput('exemptions', exemptions);
  fixture.componentRef.setInput('canWrite', canWrite);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const click = async (selector: string): Promise<void> => {
    root.querySelector<HTMLButtonElement>(selector)?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { root, click, withdraw, changed, error };
}

describe('OrderOpeningExemptionsCard', () => {
  it('liste chaque exemption, et ne la retire qu’une fois confirmée', async () => {
    const { root, click, withdraw, changed } = mount([PAUL]);
    expect(root.querySelector('[data-exemption="ex_1"]')?.textContent).toContain('Chez Paul');

    await click('[data-exemption="ex_1"] button');
    expect(withdraw).not.toHaveBeenCalled();
    expect(root.textContent).toContain('ce client ne pourra plus commander');

    await click('[data-exemption="ex_1"] [role="group"] button');
    expect(withdraw).toHaveBeenCalledWith('ex_1');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('un refus se dit, et ne demande pas de relire', async () => {
    const { click, withdraw, changed, error } = mount([PAUL]);
    withdraw.mockRejectedValueOnce(new Error('refus'));

    await click('[data-exemption="ex_1"] button');
    await click('[data-exemption="ex_1"] [role="group"] button');

    expect(error).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();
  });

  it('demande de relire après un ajout', async () => {
    const { root, click, changed } = mount([]);
    expect(root.textContent).toContain('Aucune exemption');

    await click('[data-add-exemption]');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('sans le droit d’écrire, liste sans geste', () => {
    const { root } = mount([PAUL], false);
    expect(root.querySelector('[data-exemption="ex_1"]')).not.toBeNull();
    expect(root.querySelector('button')).toBeNull();
  });
});
