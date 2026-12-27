import { EVENT_FUNCTION_SHEET_MAX_BYTES } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  eventDays,
  eventPeriodLabel,
  movedEnd,
  applicationsLabel,
  eventDayLabel,
  sheetRefusal,
} from './event-format';

function fileOf(name: string, type: string, size: number): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('sheetRefusal', () => {
  it('laisse partir un PDF sous la borne', () => {
    expect(sheetRefusal(fileOf('fiche.pdf', 'application/pdf', 1000))).toBeNull();
  });

  it('accepte un .pdf dont le navigateur ne dit pas le type', () => {
    expect(sheetRefusal(fileOf('fiche.PDF', '', 1000))).toBeNull();
  });

  it('refuse un Excel en disant de l’exporter en PDF', () => {
    const file = fileOf(
      'fiche.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      1000,
    );
    expect(sheetRefusal(file)).toContain('exportez la fiche en PDF');
  });

  it('refuse au-delà de la borne, et la laisse passer à la borne', () => {
    const max = EVENT_FUNCTION_SHEET_MAX_BYTES;
    expect(sheetRefusal(fileOf('f.pdf', 'application/pdf', max))).toBeNull();
    expect(sheetRefusal(fileOf('f.pdf', 'application/pdf', max + 1))).toContain('20 Mo');
  });
});

describe('les libellés', () => {
  it('nomme les applications connues et garde les autres telles quelles', () => {
    expect(applicationsLabel(['lafoliecoffee', 'autre'])).toBe('La Folie Coffee, autre');
  });

  it('dit le jour sans glisser d’un fuseau', () => {
    expect(eventDayLabel('2026-12-12')).toBe('samedi 12 décembre 2026');
  });
});

describe('les jours d’un événement', () => {
  it('se comptent par-dessus la fin d’année, et un seul jour en fait un', () => {
    expect(eventDays('2026-12-30', '2027-01-01')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ]);
    expect(eventDays('2026-12-12', '2026-12-12')).toEqual(['2026-12-12']);
  });

  it('se disent en un jour ou en une période', () => {
    expect(eventPeriodLabel({ date: '2026-12-12' })).toBe('samedi 12 décembre 2026');
    expect(eventPeriodLabel({ date: '2026-12-12', endDate: '2026-12-13' })).toBe(
      'Du samedi 12 décembre 2026 au dimanche 13 décembre 2026',
    );
  });

  it('gardent leur durée quand le premier change ; une date vidée ne bouge rien', () => {
    expect(movedEnd('2026-12-14', '2026-12-12', '2026-12-31')).toBe('2027-01-02');
    expect(movedEnd('2026-12-14', '2026-12-12', '')).toBe('2026-12-14');
  });
});
