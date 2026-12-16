import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { CADENCE } from '../__tests__/cycle-count-fixture';
import { CycleCountService } from '../data/cycle-count.service';
import { CountCadencePanel } from './count-cadence-panel';

async function render() {
  const setCadence = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: CycleCountService, useValue: { setCadence } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CountCadencePanel);
  fixture.componentRef.setInput('data', { cadence: CADENCE });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, setCadence, close };
}

describe('CountCadencePanel', () => {
  it('enregistre, et rend les nouvelles fréquences', async () => {
    const { panel, setCadence, close } = await render();
    expect(panel.canSubmit()).toBe(false);
    panel.sometimes.set(6);
    await panel.submit();
    const changed = { ...CADENCE, bMonths: 6 };
    expect(setCadence).toHaveBeenCalledWith(changed);
    expect(close).toHaveBeenCalledWith(changed);
  });

  it('un article très vendu compté moins souvent qu’un autre ne part pas', async () => {
    const { fixture, panel, root, setCadence } = await render();
    panel.often.set(4);
    await fixture.whenStable();
    expect(root.querySelector('[data-problem]')?.textContent).toContain('au moins aussi souvent');
    await panel.submit();
    expect(setCadence).not.toHaveBeenCalled();
  });

  it('un refus reste dans le panneau', async () => {
    const { fixture, panel, root, setCadence, close } = await render();
    setCadence.mockRejectedValueOnce(httpRefusal('Ces fréquences ne vont pas.'));
    panel.rarely.set(24);
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('ne vont pas');
    expect(close).not.toHaveBeenCalled();
  });
});
