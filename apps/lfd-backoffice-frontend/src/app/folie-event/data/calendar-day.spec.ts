import { describe, expect, it } from 'vitest';

import { calendarDay } from '../__tests__/fixtures';
import { dayNotes, dayState, daysToPrepare } from './calendar-day';

const DATE = {
  id: 'ev_1',
  number: 'EV-1',
  status: 'published' as const,
  version: 1,
  handEdited: false,
  theme: null,
  movedTo: null,
};

describe('calendar-day', () => {
  it('dayState : sauté avant tout, puis l’état de la date, puis passé, puis à préparer', () => {
    expect(dayState(calendarDay({ skipped: true, date: DATE })).label).toBe('Sauté');
    expect(dayState(calendarDay({ date: DATE, past: true }))).toEqual({
      label: 'Publié',
      variant: 'success',
    });
    expect(dayState(calendarDay({ past: true })).label).toBe('Passé');
    expect(dayState(calendarDay())).toEqual({ label: 'À préparer', variant: 'info' });
    expect(dayState(calendarDay({ startTimeExists: false }))).toEqual({
      label: 'Heure inexistante',
      variant: 'alert',
    });
  });

  it('dayNotes dit ce qui sort de l’ordinaire', () => {
    expect(dayNotes(calendarDay())).toEqual([]);
    expect(
      dayNotes(
        calendarDay({
          added: true,
          outOfPeriod: true,
          date: { ...DATE, movedTo: '2030-01-11', handEdited: true },
        }),
      ),
    ).toEqual(['ajouté', 'hors période', 'déplacé', 'modifié à la main']);
  });

  it('daysToPrepare ne garde que les jours à venir, ni sautés ni déjà créés', () => {
    const open = calendarDay({ day: '2030-01-10' });
    const days = [
      open,
      calendarDay({ day: '2030-01-17', skipped: true }),
      calendarDay({ day: '2030-01-03', past: true }),
      calendarDay({ day: '2030-01-24', date: DATE }),
    ];
    expect(daysToPrepare(days)).toEqual([open]);
  });
});
