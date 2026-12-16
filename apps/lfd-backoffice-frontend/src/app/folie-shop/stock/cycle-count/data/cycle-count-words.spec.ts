import { describe, expect, it } from 'vitest';

import { CADENCE, NEVER, TODAY_LIST } from '../__tests__/cycle-count-fixture';
import { everyLabel, frequencyLabel, lastCountLabel, progressLabel } from './cycle-count-words';

describe('les mots de l’inventaire tournant', () => {
  it('dit la fréquence, jamais la lettre de la classe', () => {
    expect(frequencyLabel('A', CADENCE)).toBe('Tous les mois');
    expect(frequencyLabel('B', CADENCE)).toBe('Tous les 3 mois');
    expect(frequencyLabel('C', CADENCE)).toBe('Tous les ans');
    expect(everyLabel(18)).toBe('Tous les 18 mois');
    expect(everyLabel(24)).toBe('Tous les 2 ans');
    expect(lastCountLabel(NEVER)).toBe('Jamais compté');
  });

  it('dit combien il en reste, et en combien de fois', () => {
    const progress = progressLabel(TODAY_LIST);
    expect(progress.title).toBe('5 articles à compter');
    expect(progress.text).toContain('en 3 fois');
    expect(progress.text).not.toContain('normal au début');
  });

  it('au début, rassure au lieu d’alerter', () => {
    const progress = progressLabel({ ...TODAY_LIST, dueCount: 1, lines: [NEVER] });
    expect(progress.title).toBe('1 article à compter');
    expect(progress.text).toContain('normal au début');
    expect(progress.text).toContain('c’est fini');
  });
});
