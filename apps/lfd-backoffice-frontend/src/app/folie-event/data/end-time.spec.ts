import { describe, expect, it } from 'vitest';

import { endHint, hoursFrom, minutesOf } from './end-time';

const at = (startTime: string, endTime: string, extraDays = 0) => ({
  startTime,
  endTime,
  extraDays,
});

describe('end-time', () => {
  it('compte du début à la fin, le lendemain quand la fin ne suit pas', () => {
    expect(minutesOf(at('09:30', '10:15'), null)).toBe(45);
    expect(minutesOf(at('15:00', '19:00'), '2030-01-10')).toBe(240);
    expect(minutesOf(at('22:00', '03:00'), '2030-01-10')).toBe(300);
    expect(minutesOf(at('22:00', '00:00'), null)).toBe(120);
    expect(minutesOf(at('10:00', '10:00'), null)).toBe(1440);
    expect(minutesOf(at('', '10:00'), null)).toBeNull();
    expect(minutesOf(at('10:00', ''), '2030-01-10')).toBeNull();
  });

  it('une durée enregistrée fait l’aller-retour, même sur trois jours', () => {
    for (const day of [null, '2030-01-10', '2027-03-27']) {
      for (const minutes of [1, 45, 119, 120, 300, 1439, 1440, 1441, 3000, 4320]) {
        expect(minutesOf(hoursFrom('22:00', minutes, day), day)).toBe(minutes);
      }
    }
  });

  it('la nuit du changement d’heure, la fin saisie est celle de la pendule', () => {
    expect(minutesOf(at('22:00', '05:00'), '2027-03-27')).toBe(360);
    expect(minutesOf(at('22:00', '05:00'), '2027-10-30')).toBe(480);
    expect(hoursFrom('22:00', 360, '2027-03-27').endTime).toBe('05:00');
    // Fin octobre, « 02:00 » existe deux fois : la première est retenue.
    expect(hoursFrom('22:00', 300, '2027-10-30').endTime).toBe('02:00');
    expect(minutesOf(at('22:00', '02:00'), '2027-10-30')).toBe(240);
  });

  it('se relit en clair', () => {
    expect(endHint(at('09:30', '10:15'), null)).toBe('45 min');
    expect(endHint(at('18:00', '19:30'), null)).toBe('1 h 30');
    expect(endHint(at('22:00', '03:00'), null)).toBe('5 h, le lendemain');
    expect(endHint(at('10:00', '12:00', 2), null)).toBe('50 h, 2 jours après');
    expect(endHint(at('10:00', ''), null)).toBe('');
  });
});
