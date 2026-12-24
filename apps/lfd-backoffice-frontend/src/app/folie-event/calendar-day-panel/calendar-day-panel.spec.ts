import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  ChooseFolieEventDayThemePayload,
  FolieEventCalendarDayView,
  FolieEventCalendarDateView,
  SkipFolieEventDayPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import {
  calendarDay,
  notifyDouble,
  recurring,
  refusal,
  settle,
  theme,
} from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { type Occurrence, RecurringEventsService } from '../data/recurring-events.service';
import { CalendarDayPanel } from './calendar-day-panel';

const DRAFT_DATE: FolieEventCalendarDateView = {
  id: 'ev_9',
  number: 'EV-9',
  status: 'draft',
  version: 2,
  handEdited: false,
  theme: null,
  movedTo: null,
};

const AT = { slotId: 'slot_1', day: '2030-01-10' };

async function render(day: FolieEventCalendarDayView, canWrite = true) {
  const chooseTheme = vi.fn(
    async (_id: string, _at: Occurrence, _payload: ChooseFolieEventDayThemePayload) => undefined,
  );
  const skipDay = vi.fn(
    async (_id: string, _at: Occurrence, _payload: SkipFolieEventDayPayload) => undefined,
  );
  const resumeDay = vi.fn(async (_id: string, _at: Occurrence, _version: number) => undefined);
  const themes = vi.fn(async () => [theme('t_1'), theme('t_2')]);
  const close = vi.fn();
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: RecurringEventsService, useValue: { chooseTheme, skipDay, resumeDay } },
      { provide: ProgrammeService, useValue: { themes } },
    ],
  });
  const fixture = TestBed.createComponent(CalendarDayPanel);
  fixture.componentRef.setInput('data', { recurring: recurring(), day, version: 11, canWrite });
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    panel: fixture.componentInstance,
    root,
    chooseTheme,
    skipDay,
    resumeDay,
    themes,
    close,
  };
}

describe('CalendarDayPanel', () => {
  it('un jour passé ne se modifie plus, et ne charge pas les thèmes', async () => {
    const { panel, themes } = await render(calendarDay({ past: true }));
    expect(panel.changeable()).toBe(false);
    expect(panel.canSkip()).toBe(false);
    expect(themes).not.toHaveBeenCalled();
  });

  it('une date publiée ou suspendue se change sur sa page, pas ici', async () => {
    for (const status of ['published', 'paused', 'cancelled'] as const) {
      TestBed.resetTestingModule();
      const { panel } = await render(calendarDay({ date: { ...DRAFT_DATE, status } }));
      expect(panel.changeable()).toBe(false);
    }
  });

  it('hors période ou sans droit d’écrire, rien ne se change', async () => {
    expect((await render(calendarDay({ outOfPeriod: true }))).panel.changeable()).toBe(false);
    TestBed.resetTestingModule();
    expect((await render(calendarDay(), false)).panel.changeable()).toBe(false);
  });

  it('un brouillon à venir se change, et ses thèmes se chargent pour sa société', async () => {
    const { panel, themes } = await render(calendarDay({ date: DRAFT_DATE }));
    expect(panel.changeable()).toBe(true);
    expect(themes).toHaveBeenCalledExactlyOnceWith('active', 'le_1');
  });

  it('une date retouchée ne se saute qu’une fois la case cochée', async () => {
    const { panel, skipDay } = await render(
      calendarDay({ date: { ...DRAFT_DATE, handEdited: true } }),
    );
    expect(panel.canSkip()).toBe(false);
    panel.evenIfEdited.set(true);
    expect(panel.canSkip()).toBe(true);
    await panel.skip();
    expect(skipDay).toHaveBeenCalledExactlyOnceWith('rec_1', expect.objectContaining(AT), {
      version: 11,
      evenIfEdited: true,
    });
  });

  it('un thème s’enregistre seulement s’il change, sous la version du calendrier', async () => {
    const { panel, chooseTheme, close } = await render(calendarDay());
    expect(panel.canSaveTheme()).toBe(false);
    panel.theme.set('t_2');
    expect(panel.canSaveTheme()).toBe(true);
    await panel.saveTheme();
    expect(chooseTheme).toHaveBeenCalledExactlyOnceWith('rec_1', expect.objectContaining(AT), {
      version: 11,
      themeId: 't_2',
      evenIfEdited: false,
    });
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('revenir à la rotation efface un thème choisi à la main', async () => {
    const { panel, chooseTheme } = await render(
      calendarDay({ theme: { id: 't_1', name: 'Thème t_1', archived: false, chosenByHand: true } }),
    );
    expect(panel.theme()).toBe('t_1');
    panel.theme.set(null);
    await panel.saveTheme();
    expect(chooseTheme).toHaveBeenCalledWith('rec_1', expect.objectContaining(AT), {
      version: 11,
      themeId: null,
      evenIfEdited: false,
    });
  });

  it('reprend un jour sauté', async () => {
    const { panel, resumeDay } = await render(calendarDay({ skipped: true }));
    await panel.resume();
    expect(resumeDay).toHaveBeenCalledExactlyOnceWith('rec_1', expect.objectContaining(AT), 11);
  });

  it('garde le refus de l’API dans le panneau, sans fermer', async () => {
    const { fixture, panel, root, skipDay, close } = await render(calendarDay());
    skipDay.mockRejectedValueOnce(refusal('Le calendrier a changé : rouvrez ce jour.'));
    await panel.skip();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('rouvrez ce jour');
    expect(close).not.toHaveBeenCalled();
  });
});
