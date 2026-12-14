import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  GESTURE_INTERRUPTED,
  gestureConfirmation,
  gestureErrorMessage,
  gestureOutcomeOf,
  gestureSubmitLabel,
} from './gesture-outcome';

describe('l’issue d’un geste d’argent', () => {
  it('dit « Appliquée » ou « Proposée » selon la réponse', () => {
    expect(gestureConfirmation(gestureOutcomeOf({ id: 'p', applied: false, approval: null }))).toBe(
      'Proposée — elle attend une autre personne.',
    );
    expect(gestureConfirmation('applied')).toBe('Appliquée.');
  });

  it('le bouton ne dit « Appliquer » que réglage lu et éteint', () => {
    expect(gestureSubmitLabel(false)).toBe('Appliquer');
    expect(gestureSubmitLabel(true)).toBe('Proposer');
    expect(gestureSubmitLabel(null)).toBe('Proposer');
  });

  it('une interruption se dit à part, un refus tel quel', () => {
    const refused = (code: string): HttpErrorResponse =>
      new HttpErrorResponse({ status: 409, error: { code, message: 'Déjà facturée.' } });

    expect(gestureErrorMessage(refused('accounting.proposal.execution_interrupted'), 'x')).toBe(
      GESTURE_INTERRUPTED,
    );
    expect(gestureErrorMessage(refused('accounting.proposal.execution_failed'), 'x')).toBe(
      'Déjà facturée.',
    );
  });
});
