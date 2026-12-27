import { describe, expect, it } from 'vitest';

import { graceEndSentence, graceLabel, planStopSentence } from './cutoff-format';

const rule = (daysBefore: number, time: string, graceMinutes: number) => ({
  daysBefore,
  time,
  graceMinutes,
});

describe('planStopSentence — la plus tardive des deux heures', () => {
  it.each([
    ['le réassort, plus tardif', rule(1, '18:00', 0), '23:00', 'La veille à 23:00'],
    ['le rattrapage, plus tardif', rule(1, '22:30', 60), '23:00', 'La veille à 23:30'],
    ['un rattrapage qui passe minuit', rule(1, '23:30', 60), '23:00', 'Le jour même à 00:30'],
    ['une limite générale l’avant-veille', rule(2, '12:00', 0), '18:00', 'La veille à 18:00'],
    ['une limite le jour même', rule(0, '06:00', 15), '23:00', 'Le jour même à 06:15'],
  ])('%s', (_case, general, resupply, expected) => {
    expect(planStopSentence(general, resupply)).toBe(expected);
  });
});

describe('graceEndSentence', () => {
  it('garde le jour de la limite', () => {
    expect(graceEndSentence(rule(2, '18:00', 45))).toBe("L'avant-veille à 18:45");
  });

  it('dit le lendemain quand une limite du jour même passe minuit', () => {
    expect(graceEndSentence(rule(0, '23:30', 60))).toBe('Le lendemain à 00:30');
  });
});

describe('graceLabel', () => {
  it.each([
    [0, 'Aucun — la limite est ferme'],
    [45, '45 minutes'],
    [60, '1 heure'],
    [120, '2 heures'],
  ])('%i', (minutes, label) => {
    expect(graceLabel(minutes)).toBe(label);
  });
});
