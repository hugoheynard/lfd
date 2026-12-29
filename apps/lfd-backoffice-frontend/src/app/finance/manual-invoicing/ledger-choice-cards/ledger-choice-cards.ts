import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  OUTSIDE_LEDGER_ACTIVITY_ID,
  UNCLASSIFIED_ACTIVITY_ID,
  type AccountingActivityView,
} from '@lfd/backoffice-contracts';
import { FoldChoiceCardComponent, FoldChoiceGroupComponent, FoldListboxComponent } from 'fold-ng';

import { ledgerSideOf, salesActivityOptions } from '../ledger-choice';

/**
 * **Le choix comptable, une carte par choix** : chacune dit ce qu'elle
 * entraîne (demandé par Hugo le 2026-12-29). Partagé par la saisie et la fiche
 * d'une facture. « Dans l'export » demande sous quelle activité.
 */
@Component({
  selector: 'app-ledger-choice-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldChoiceCardComponent, FoldChoiceGroupComponent, FoldListboxComponent],
  templateUrl: './ledger-choice-cards.html',
  styleUrl: './ledger-choice-cards.scss',
})
export class LedgerChoiceCards {
  readonly activities = input<readonly AccountingActivityView[]>([]);
  /** Réglée au compte, la pièce serait prélevée : « Hors circuits » se ferme. */
  readonly onAccount = input(false);
  /** L'activité choisie, « À ranger » et « Hors circuits » comprises. */
  readonly value = model.required<string>();

  protected readonly side = computed(() => ledgerSideOf(this.value()));
  protected readonly options = computed(() => salesActivityOptions(this.activities()));

  protected readonly outsideDescription = computed(() =>
    this.onAccount()
      ? 'Impossible ici : réglée au compte, la facture entrerait dans un prélèvement.'
      : "Jamais dans l'export, ni en prélèvement. Elle garde son numéro et sa TVA reste due : transmettez-la au cabinet vous-même.",
  );

  protected chooseSide(side: string | null): void {
    if (side === null || side === this.side()) {
      return;
    }
    switch (side) {
      case 'later':
        this.value.set(UNCLASSIFIED_ACTIVITY_ID);
        return;
      case 'outside':
        this.value.set(OUTSIDE_LEDGER_ACTIVITY_ID);
        return;
      case 'export': {
        // La première est proposée et reste sous les yeux : on la change juste dessous.
        const [first] = this.options();
        if (first !== undefined) {
          this.value.set(first.value);
        }
      }
    }
  }

  protected chooseActivity(activityId: string): void {
    this.value.set(activityId);
  }
}
