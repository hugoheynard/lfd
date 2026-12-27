import { TestBed } from '@angular/core/testing';
import type { OrderCutoffSettingsPatch } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffSettingsService } from '../../order-cutoff-settings.service';
import { ResupplyTimeDialog, type ResupplyTimeDialogData } from './resupply-time-dialog';

const DATA: ResupplyTimeDialogData = { time: '20:00' };

function mount() {
  const update = vi.fn((_patch: OrderCutoffSettingsPatch) => Promise.resolve());
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [ResupplyTimeDialog],
    providers: [
      { provide: OrderCutoffSettingsService, useValue: { update } },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ResupplyTimeDialog);
  fixture.componentRef.setInput('data', DATA);
  fixture.detectChanges();
  return { fixture, update, close, root: fixture.nativeElement as HTMLElement };
}

describe('ResupplyTimeDialog', () => {
  it('n’envoie que sa clé, puis se ferme', async () => {
    const { fixture, update, close } = mount();
    fixture.componentInstance['time'].set('21:30');
    await fixture.componentInstance['submit']();

    expect(update.mock.calls).toEqual([[{ resupplyCutoffTime: '21:30' }]]);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('n’envoie rien quand la valeur est inchangée ou vidée', async () => {
    const { fixture, update } = mount();
    await fixture.componentInstance['submit']();
    fixture.componentInstance['time'].set('');
    await fixture.componentInstance['submit']();

    expect(update).not.toHaveBeenCalled();
  });

  it('montre le refus du serveur et garde le brouillon', async () => {
    const { fixture, update, close, root } = mount();
    update.mockRejectedValueOnce(new Error('refusé'));
    fixture.componentInstance['time'].set('21:30');
    await fixture.componentInstance['submit']();
    fixture.detectChanges();

    expect(root.querySelector('[data-dialog-refusal]')?.textContent).toContain(
      "n'a pas pu être enregistrée",
    );
    expect(fixture.componentInstance['time']()).toBe('21:30');
    expect(close).not.toHaveBeenCalled();
  });
});
