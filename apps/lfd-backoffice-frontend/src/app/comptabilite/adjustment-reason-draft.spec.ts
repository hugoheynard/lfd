import { ADJUSTMENT_REASON_TEXT_MAX } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { AdjustmentReasonDraft } from './adjustment-reason-draft';

/** Le motif est obligatoire ; « Autre » exige sa précision ; la précision a sa borne. */
describe('AdjustmentReasonDraft', () => {
  it('n’est complet qu’avec un motif', () => {
    const draft = new AdjustmentReasonDraft<'shortfall_not_declared' | 'other'>();
    expect(draft.complete()).toBe(false);

    draft.code.set('shortfall_not_declared');
    expect(draft.complete()).toBe(true);
    expect(draft.hint()).toContain('Facultative.');
  });

  it('« Autre » exige une précision', () => {
    const draft = new AdjustmentReasonDraft<'shortfall_not_declared' | 'other'>();
    draft.code.set('other');
    expect(draft.asksText()).toBe(true);
    expect(draft.hint()).toContain('Obligatoire pour « Autre ».');
    draft.text.set('   ');
    expect(draft.complete()).toBe(false);

    draft.text.set('Livré par erreur au voisin');
    expect(draft.complete()).toBe(true);
  });

  it('une précision trop longue ne se propose pas', () => {
    const draft = new AdjustmentReasonDraft<'other'>();
    draft.code.set('other');
    draft.text.set('x'.repeat(ADJUSTMENT_REASON_TEXT_MAX + 1));

    expect(draft.tooLong()).toBe(true);
    expect(draft.complete()).toBe(false);
  });
});
