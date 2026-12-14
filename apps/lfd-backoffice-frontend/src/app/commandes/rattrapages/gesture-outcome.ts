import { inject, signal } from '@angular/core';
import type { AdjustmentProposalOutcomeView } from '@lfd/contracts';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';

import { AccountingAdjustmentsService } from '../../comptabilite/accounting-adjustments.service';

/**
 * **Ce qu'un geste d'argent a fait** (`le-pointage-et-les-rattrapages.md`,
 * réglage « Validation à quatre yeux », décidé par Hugo le 2026-12-14) :
 * réglage éteint, son auteur l'applique ; allumé, il attend une autre
 * personne. Le dialogue ferme sur cette issue, et l'hôte la dit.
 */
export type GestureOutcome = 'applied' | 'proposed';

/** Le dialogue a fermé sur un geste fait ; fermé sans geste, il rend `undefined`. */
export function isGestureOutcome(closed: unknown): closed is GestureOutcome {
  return closed === 'applied' || closed === 'proposed';
}

/** L'issue que le serveur rend, dite en un mot. */
export function gestureOutcomeOf(view: AdjustmentProposalOutcomeView): GestureOutcome {
  return view.applied ? 'applied' : 'proposed';
}

/** La confirmation d'un geste, une fois le dialogue fermé. */
export function gestureConfirmation(outcome: GestureOutcome): string {
  return outcome === 'applied' ? 'Appliquée.' : 'Proposée — elle attend une autre personne.';
}

/**
 * Le bouton du dialogue : « Appliquer » quand la validation à quatre yeux est
 * éteinte, « Proposer » sinon — et tant que le réglage n'est pas lu, comme le
 * serveur lit une ligne absente (allumé).
 */
export function gestureSubmitLabel(fourEyes: boolean | null): string {
  return fourEyes === false ? 'Appliquer' : 'Proposer';
}

/** Le code de l'API : la validation enchaînée a été interrompue, la proposition attend. */
const EXECUTION_INTERRUPTED = 'accounting.proposal.execution_interrupted';

/** Ce que dit une validation enchaînée interrompue : réessayer l'achève, sous la même intention. */
export const GESTURE_INTERRUPTED = 'La correction est enregistrée mais pas appliquée : réessayez.';

/** Le refus d'un geste : une interruption se dit à part, le reste tel que le serveur le rédige. */
export function gestureErrorMessage(caught: unknown, fallback: string): string {
  return httpErrorCode(caught) === EXECUTION_INTERRUPTED
    ? GESTURE_INTERRUPTED
    : httpErrorMessage(caught, fallback);
}

/**
 * Le réglage « Validation à quatre yeux », lu pour le libellé du bouton. Se
 * construit dans un contexte d'injection (champ d'un composant). Une lecture
 * refusée laisse `null` : le bouton dit « Proposer », et la confirmation dit
 * de toute façon ce que le serveur a fait.
 */
export class FourEyesSetting {
  private readonly api = inject(AccountingAdjustmentsService);
  readonly enabled = signal<boolean | null>(null);

  constructor() {
    void this.read();
  }

  private async read(): Promise<void> {
    try {
      this.enabled.set((await this.api.adjustmentFourEyes()).enabled);
    } catch {
      this.enabled.set(null);
    }
  }
}
