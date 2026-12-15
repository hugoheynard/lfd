import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { BillingRhythmsCalendarView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import { FoldCalloutComponent, FoldPageSectionComponent, FoldSurfaceDirective } from 'fold-ng';

import { BillingRhythmsService } from '../../billing-rhythms.service';
import { RhythmLanes } from '../../rhythm-lanes/rhythm-lanes';
import { PAGE_TITLE } from '../procedure-wording';

/**
 * **La bande de tête de l'espace** : où en sont les trois rythmes de
 * facturation sur le mois, au-dessus de la table des procédures (décidé par
 * Hugo le 2026-12-15).
 *
 * Elle lit elle-même son calendrier : sa panne coûte la bande, jamais la table.
 * Un changement de mois garde l'ancien à l'écran pendant la lecture.
 */
@Component({
  selector: 'app-procedure-masthead',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldPageSectionComponent, FoldSurfaceDirective, RhythmLanes],
  templateUrl: './procedure-masthead.html',
  styleUrl: './procedure-masthead.scss',
})
export class ProcedureMasthead {
  /** L'entité affichée ; `null` tant qu'elle n'est pas connue, ou sans entité. */
  readonly entityId = input.required<string | null>();

  private readonly api = inject(BillingRhythmsService);

  protected readonly title = PAGE_TITLE;
  protected readonly calendar = signal<BillingRhythmsCalendarView | null>(null);
  protected readonly error = signal<string | null>(null);
  /** La dernière lecture demandée : une réponse en retard ne remplace pas la suivante. */
  private asked = 0;

  constructor() {
    effect(() => {
      const entityId = this.entityId();
      untracked(() => {
        this.calendar.set(null);
        void this.load(entityId, null);
      });
    });
  }

  protected showMonth(month: string): void {
    void this.load(this.entityId(), month);
  }

  /** `month` nul : le mois en cours, que le serveur choisit. */
  private async load(entityId: string | null, month: string | null): Promise<void> {
    const ticket = ++this.asked;
    this.error.set(null);
    if (entityId === null) return;
    try {
      const calendar = await this.api.calendar(entityId, month);
      if (ticket === this.asked) this.calendar.set(calendar);
    } catch (caught) {
      if (ticket === this.asked) {
        this.error.set(httpErrorMessage(caught, 'Rythmes de prélèvement illisibles.'));
      }
    }
  }
}
