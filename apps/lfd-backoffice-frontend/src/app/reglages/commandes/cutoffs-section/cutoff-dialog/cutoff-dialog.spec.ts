import { TestBed } from '@angular/core/testing';
import type { OrderCutoffPayload, OrderCutoffView } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffsService } from '../../order-cutoffs.service';
import { CutoffDialog } from './cutoff-dialog';

const RULE: OrderCutoffView = {
  id: 'cut_1',
  pickupAddressId: null,
  pickupLabel: null,
  weekday: null,
  daysBefore: 1,
  time: '18:00',
  graceMinutes: 30,
};

/** `stored` est ce que la base porte à l'enregistrement, peut-être changé depuis l'ouverture. */
function mount(rule: OrderCutoffView | null, stored: OrderCutoffView | null = rule) {
  const define = vi.fn((_payload: OrderCutoffPayload) => Promise.resolve());
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [CutoffDialog],
    providers: [
      {
        provide: OrderCutoffsService,
        useValue: { general: () => Promise.resolve(stored), define },
      },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CutoffDialog);
  fixture.componentRef.setInput('data', { rule });
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const save = async (): Promise<void> => {
    root.querySelector<HTMLButtonElement>('[data-dialog-save]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { define, close, root, save };
}

describe('CutoffDialog — l’heure seule', () => {
  it('garde le rattrapage lu en base, pas celui de l’ouverture', async () => {
    const { define, close, save } = mount(RULE, { ...RULE, graceMinutes: 60 });
    await save();

    expect(define).toHaveBeenCalledWith(
      expect.objectContaining({ daysBefore: 1, time: '18:00', graceMinutes: 60 }),
    );
    expect(close).toHaveBeenCalledWith(true);
  });

  it('pose une première règle sans rattrapage', async () => {
    const { define, save } = mount(null);
    await save();

    expect(define).toHaveBeenCalledWith(expect.objectContaining({ graceMinutes: 0 }));
  });

  it('garde le refus du serveur dans le dialogue, qui reste ouvert', async () => {
    const { define, close, root, save } = mount(RULE);
    define.mockRejectedValueOnce(new Error('refus'));
    await save();

    expect(root.querySelector('[data-dialog-refusal]')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});
