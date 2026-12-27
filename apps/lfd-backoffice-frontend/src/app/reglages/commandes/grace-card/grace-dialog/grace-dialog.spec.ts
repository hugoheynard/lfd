import { TestBed } from '@angular/core/testing';
import type { OrderCutoffPayload, OrderCutoffView } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffsService } from '../../order-cutoffs.service';
import { GraceDialog } from './grace-dialog';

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
function mount(rule: OrderCutoffView, stored: OrderCutoffView | null = rule) {
  const define = vi.fn((_payload: OrderCutoffPayload) => Promise.resolve());
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [GraceDialog],
    providers: [
      {
        provide: OrderCutoffsService,
        useValue: { general: () => Promise.resolve(stored), define },
      },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(GraceDialog);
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

describe('GraceDialog — la durée seule', () => {
  it('garde l’heure lue en base, pas celle de l’ouverture', async () => {
    const { define, close, save } = mount(RULE, { ...RULE, daysBefore: 2, time: '20:00' });
    await save();

    expect(define).toHaveBeenCalledWith(
      expect.objectContaining({ daysBefore: 2, time: '20:00', graceMinutes: 30 }),
    );
    expect(close).toHaveBeenCalledWith(true);
  });

  it('dit la fenêtre, et qu’elle n’ouvre pas la commande', () => {
    const recap = mount(RULE).root.querySelector('[data-grace-recap]')?.textContent ?? '';

    expect(recap).toContain("De la veille à 18:00 jusqu'à la veille à 18:30");
    expect(recap).toContain('invitation à appeler');
  });

  it('propose la durée en vigueur même hors des paliers', () => {
    const { root } = mount({ ...RULE, graceMinutes: 90 });

    expect(root.textContent).toContain('90 minutes');
  });

  it('garde le refus du serveur dans le dialogue, qui reste ouvert', async () => {
    const { define, close, root, save } = mount(RULE);
    define.mockRejectedValueOnce(new Error('refus'));
    await save();

    expect(root.querySelector('[data-dialog-refusal]')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});
