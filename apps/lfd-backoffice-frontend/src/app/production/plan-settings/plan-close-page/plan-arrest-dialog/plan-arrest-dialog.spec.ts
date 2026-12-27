import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  ProductionPlanArrestPayload,
  ProductionPlanArrestView,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { ProductionSettingsService } from '../../../production-settings.service';
import { PlanArrestDialog } from './plan-arrest-dialog';

const EVE_23 = { daysBefore: 1, time: '23:00' };
const MANUAL: ProductionPlanArrestView = {
  mode: 'manual',
  fallback: { daysBefore: 0, time: '04:00' },
};

function mount(arrest: ProductionPlanArrestView, planStop: typeof EVE_23 | null = EVE_23) {
  const savePlanArrest = vi.fn((_payload: ProductionPlanArrestPayload) => Promise.resolve());
  const close = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PlanArrestDialog],
    providers: [
      { provide: ProductionSettingsService, useValue: { savePlanArrest } },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(PlanArrestDialog);
  fixture.componentRef.setInput('data', { arrest, planStop });
  fixture.detectChanges();
  return { fixture, savePlanArrest, close, root: fixture.nativeElement as HTMLElement };
}

function pick(
  fixture: ComponentFixture<PlanArrestDialog>,
  selector: string,
  event: string,
  value: unknown,
): void {
  fixture.debugElement.query(By.css(selector)).triggerEventHandler(event, value);
  fixture.detectChanges();
}

async function save(fixture: ComponentFixture<PlanArrestDialog>): Promise<void> {
  (fixture.nativeElement as HTMLElement)
    .querySelector<HTMLButtonElement>('[data-dialog-save]')
    ?.click();
  await fixture.whenStable();
  fixture.detectChanges();
}

const effectOf = (root: HTMLElement): string =>
  root.querySelector('[data-arrest-effect]')?.textContent?.replace(/\s+/gu, ' ').trim() ?? '';

describe('PlanArrestDialog', () => {
  it('ne propose aucune valeur, et réclame le jour et l’heure du secours', async () => {
    const { fixture, savePlanArrest, root } = mount({ mode: 'automatic' });
    pick(fixture, '[data-arrest-mode]', 'selectionChange', 'manual');

    expect(root.querySelector<HTMLInputElement>('[data-fallback-time] input')?.value).toBe('');
    expect(root.querySelector('[data-fallback-day]')?.textContent).toContain('Choisir le jour');
    expect(root.querySelectorAll('[role="alert"]')).toHaveLength(0);

    await save(fixture);
    expect(savePlanArrest).not.toHaveBeenCalled();
    const errors = [...root.querySelectorAll('[role="alert"]')].map((el) => el.textContent?.trim());
    expect(errors).toEqual([
      'Choisissez la veille ou le jour même.',
      'Indiquez une heure, par exemple au format 00:00.',
    ]);
  });

  it('dit le jour et l’heure obtenus, puis enregistre', async () => {
    const { fixture, savePlanArrest, close, root } = mount({ mode: 'automatic' });
    pick(fixture, '[data-arrest-mode]', 'selectionChange', 'manual');
    pick(fixture, '[data-fallback-day]', 'selectionChange', 0);
    pick(fixture, '[data-fallback-time]', 'valueChange', '04:30');

    expect(effectOf(root)).toBe(
      'Le plan pourra être arrêté à la main dès la veille à 23 h. Si personne ne le fait, il s’arrêtera seul le jour même à 4 h 30. Si cette heure est déjà passée pour un plan encore ouvert, il restera à arrêter à la main.',
    );
    await save(fixture);
    expect(savePlanArrest).toHaveBeenCalledWith({
      mode: 'manual',
      fallback: { daysBefore: 0, time: '04:30' },
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un secours avant l’heure d’arrêt : dit que c’est l’arrêt qui compte', () => {
    const { fixture, root } = mount({ mode: 'automatic' });
    pick(fixture, '[data-arrest-mode]', 'selectionChange', 'manual');
    pick(fixture, '[data-fallback-day]', 'selectionChange', 1);
    pick(fixture, '[data-fallback-time]', 'valueChange', '20:00');

    expect(effectOf(root)).toContain('tomberait la veille à 23 h');
    expect(effectOf(root)).toContain('n’attendrait personne');
  });

  it('repasser en automatique avertit de l’arrêt dans les cinq minutes', async () => {
    const { fixture, savePlanArrest, root } = mount(MANUAL);
    pick(fixture, '[data-arrest-mode]', 'selectionChange', 'automatic');

    expect(effectOf(root)).toContain('dans les cinq minutes');
    await save(fixture);
    expect(savePlanArrest).toHaveBeenCalledWith({ mode: 'automatic' });
  });

  it('rien de changé : rien à enregistrer', () => {
    const { root } = mount(MANUAL);
    expect(root.querySelector<HTMLButtonElement>('[data-dialog-save]')?.disabled).toBe(true);
  });

  it('garde le refus du serveur dans le dialogue, qui reste ouvert', async () => {
    const { fixture, savePlanArrest, close, root } = mount(MANUAL);
    savePlanArrest.mockRejectedValueOnce(new Error('refus'));
    pick(fixture, '[data-arrest-mode]', 'selectionChange', 'automatic');
    await save(fixture);

    expect(root.querySelector('[data-dialog-refusal]')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});
