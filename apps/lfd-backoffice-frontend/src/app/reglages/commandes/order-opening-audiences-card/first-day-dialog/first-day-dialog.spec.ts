import { TestBed } from '@angular/core/testing';
import type { OrderOpeningPatch, OrderOpeningView } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { OrderOpeningService } from '../../order-opening.service';
import { FirstDayDialog, type FirstDayDialogData } from './first-day-dialog';

const VIEW = { ordersOpenToB2b: true, ordersOpenToB2c: true } as OrderOpeningView;
/** « Aujourd'hui » pour le dialogue ; les dates des fixtures ne se comparent qu'à lui. */
const NO_DAY: FirstDayDialogData = { audience: 'b2b', firstDay: null, today: '2026-10-28' };

function mount(data: FirstDayDialogData) {
  const update = vi.fn((_patch: OrderOpeningPatch) => Promise.resolve());
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [FirstDayDialog],
    providers: [
      { provide: OrderOpeningService, useValue: { update, read: () => Promise.resolve(VIEW) } },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(FirstDayDialog);
  fixture.componentRef.setInput('data', data);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const type = (value: string): void => {
    const input = root.querySelector<HTMLInputElement>('fold-date input');
    if (input === null) {
      throw new Error('Pas de champ date.');
    }
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const saveButton = (): HTMLButtonElement | null => root.querySelector('[data-dialog-save]');
  const save = async (): Promise<void> => {
    saveButton()?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { update, close, root, fixture, type, save, saveButton };
}

describe('FirstDayDialog', () => {
  it('dit l’effet de la date, l’envoie pour sa clientèle et rend le réglage relu', async () => {
    const { update, close, root, type, save, saveButton } = mount(NO_DAY);
    expect(saveButton()?.disabled).toBe(true);

    type('2026-11-02');
    expect(root.querySelector('[data-first-day-recap]')?.textContent).toContain(
      'seulement pour un retrait ou une livraison à partir du lundi 2 novembre',
    );
    await save();

    expect(update).toHaveBeenCalledWith({ firstServiceDayB2b: '2026-11-02' });
    expect(close).toHaveBeenCalledWith(VIEW);
  });

  it('🔴 un champ vidé ne retire pas la date', () => {
    const { type, saveButton } = mount({ ...NO_DAY, firstDay: '2026-11-02' });
    type('');
    expect(saveButton()?.disabled).toBe(true);
  });

  it('retire la date par son geste', async () => {
    const { update, root, fixture, save } = mount({
      ...NO_DAY,
      audience: 'b2c',
      firstDay: '2026-11-02',
    });
    root.querySelector<HTMLButtonElement>('[data-no-first-day]')?.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('pourront commander pour n’importe quel jour servi');
    await save();

    expect(update).toHaveBeenCalledWith({ firstServiceDayB2c: null });
  });

  it('garde un refus dans le dialogue, qui reste ouvert', async () => {
    const { update, close, root, type, save } = mount(NO_DAY);
    update.mockRejectedValueOnce(new Error('refus'));
    type('2026-11-02');
    await save();

    expect(root.querySelector('[data-dialog-refusal]')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});
