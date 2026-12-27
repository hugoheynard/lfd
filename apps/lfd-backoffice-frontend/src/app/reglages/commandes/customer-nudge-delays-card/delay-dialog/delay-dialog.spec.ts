import { TestBed } from '@angular/core/testing';
import type { OrderCutoffSettingsPatch } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffSettingsService } from '../../order-cutoff-settings.service';
import { DelayDialog, type DelayDialogData } from './delay-dialog';

const DATA: DelayDialogData = {
  key: 'delayWarningDelayMinutes',
  title: 'Avertir le client',
  field: 'Minutes après la fin de la tolérance',
  hint: 'La commande n’est pas prête.',
  minutes: 0,
};

function mount() {
  const update = vi.fn((_patch: OrderCutoffSettingsPatch) => Promise.resolve());
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [DelayDialog],
    providers: [
      { provide: OrderCutoffSettingsService, useValue: { update } },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(DelayDialog);
  fixture.componentRef.setInput('data', DATA);
  fixture.detectChanges();
  return { fixture, update, close, root: fixture.nativeElement as HTMLElement };
}

describe('DelayDialog', () => {
  it('n’envoie que sa clé, puis se ferme', async () => {
    const { fixture, update, close } = mount();
    fixture.componentInstance['minutes'].set(15);
    await fixture.componentInstance['submit']();

    expect(update.mock.calls).toEqual([[{ delayWarningDelayMinutes: 15 }]]);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('n’envoie rien quand la valeur est inchangée ou vidée', async () => {
    const { fixture, update } = mount();
    await fixture.componentInstance['submit']();
    fixture.componentInstance['minutes'].set(null);
    await fixture.componentInstance['submit']();

    expect(update).not.toHaveBeenCalled();
  });

  it('montre le refus du serveur et garde le brouillon', async () => {
    const { fixture, update, close, root } = mount();
    update.mockRejectedValueOnce(new Error('refusé'));
    fixture.componentInstance['minutes'].set(15);
    await fixture.componentInstance['submit']();
    fixture.detectChanges();

    expect(root.querySelector('[data-dialog-refusal]')?.textContent).toContain(
      "n'a pas pu être enregistré",
    );
    expect(fixture.componentInstance['minutes']()).toBe(15);
    expect(close).not.toHaveBeenCalled();
  });
});
