import { computed, signal } from '@angular/core';
import { ADJUSTMENT_REASON_TEXT_MAX } from '@lfd/contracts';

/** Le motif qui, dans chaque liste de motifs des rattrapages, exige un texte. */
const OTHER = 'other';

/**
 * **Le motif d'un rattrapage, en cours de saisie** : un code de la liste
 * fermée du geste, et une précision, obligatoire pour « Autre » et bornée à
 * {@link ADJUSTMENT_REASON_TEXT_MAX} caractères (`plan-pointage-avant-facture.md`,
 * § 22, « Reporté »). Le serveur juge de nouveau ; le dialogue ne fait
 * qu'empêcher d'envoyer ce qu'il refuserait.
 */
export class AdjustmentReasonDraft<C extends string> {
  readonly code = signal<C | null>(null);
  readonly text = signal('');
  readonly max = ADJUSTMENT_REASON_TEXT_MAX;

  readonly asksText = computed(() => this.code() === OTHER);
  readonly tooLong = computed(() => this.text().length > this.max);
  readonly hint = computed(() => {
    const count = `${String(this.text().length)} / ${String(this.max)} caractères.`;
    return this.asksText() ? `Obligatoire pour « Autre ». ${count}` : `Facultative. ${count}`;
  });

  /** Le code choisi, et une précision quand il la demande, dans sa borne. */
  readonly complete = computed(
    () =>
      this.code() !== null && !this.tooLong() && (!this.asksText() || this.text().trim() !== ''),
  );
}
