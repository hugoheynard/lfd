import { InjectionToken } from '@angular/core';

/**
 * Les pauses d'une fenêtre de rattrapage à articles : avant de relire la
 * simulation, avant d'enregistrer le brouillon. Une spec les raccourcit en
 * fournissant le jeton.
 */
export interface AdjustmentPauses {
  readonly previewMs: number;
  readonly draftMs: number;
}

/** Une simulation relue ~400 ms après la dernière frappe, un brouillon ~1 s après. */
export const ADJUSTMENT_PAUSES = new InjectionToken<AdjustmentPauses>('ADJUSTMENT_PAUSES', {
  factory: () => ({ previewMs: 400, draftMs: 1_000 }),
});
