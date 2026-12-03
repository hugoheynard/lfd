import type { DeliveryZoneWindowRulePayload } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { previewZoneWindows } from './zone-windows-preview';

const rule = (
  startTime: string,
  endTime: string,
  slotMinutes: number,
  weekday: DeliveryZoneWindowRulePayload['weekday'] = null,
): DeliveryZoneWindowRulePayload => ({ weekday, startTime, endTime, slotMinutes, badge: null });

describe('previewZoneWindows — les deux rendus d’une grille', () => {
  it('découpe une plage en créneaux, et en rend toutes les bornes comme échéances', () => {
    const preview = previewZoneWindows([rule('06:00', '09:00', 60)], 'mon');

    expect(preview.slots).toEqual([
      { start: '06:00', end: '07:00' },
      { start: '07:00', end: '08:00' },
      { start: '08:00', end: '09:00' },
    ]);
    expect(preview.deadlines).toEqual(['06:00', '07:00', '08:00', '09:00']);
  });

  it('ne garde que les règles du jour choisi et celles de tous les jours', () => {
    const preview = previewZoneWindows(
      [rule('06:00', '07:00', 60, 'tue'), rule('10:00', '11:00', 60)],
      'mon',
    );

    expect(preview.slots).toEqual([{ start: '10:00', end: '11:00' }]);
  });

  it('deux règles bout à bout partagent une borne, comptée une fois et triée', () => {
    const preview = previewZoneWindows(
      [rule('09:00', '10:00', 30), rule('06:00', '09:00', 90, 'mon')],
      'mon',
    );

    expect(preview.deadlines).toEqual(['06:00', '07:30', '09:00', '09:30', '10:00']);
  });

  it('un pas qui ne divise pas ne rend pas de morceau tronqué', () => {
    const preview = previewZoneWindows([rule('07:00', '08:00', 45)], 'mon');

    expect(preview.slots).toEqual([{ start: '07:00', end: '07:45' }]);
  });
});
