import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../data/gestures';
import { PlanningService } from '../data/planning.service';

/** Un an : la borne du serveur (vérifiée le 2026-12-16). */
const WEEKS_MAX = 52;

export interface CoveragePanelData {
  readonly categoryId: string;
  /** Le nom de la catégorie, ou ce qui la situe. */
  readonly name: string;
  /** `null` : pas encore réglée. */
  readonly weeks: number | null;
}

/**
 * **La couverture voulue d'une catégorie** (`plan-stock.md`, § 10.3) : combien de
 * semaines de ventes une commande doit couvrir après son arrivée. Le geste pose
 * un état, sans clé d'intention.
 */
@Component({
  selector: 'app-coverage-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './coverage-panel.html',
  styleUrl: './coverage-panel.scss',
})
export class CoveragePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(PlanningService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<CoveragePanelData>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly weeks = linkedSignal(() => this.data().weeks);
  protected readonly weeksMax = WEEKS_MAX;
  readonly canSubmit = computed(() => this.weeks() !== null && !this.gesture.busy());

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const weeks = this.weeks();
    if (weeks === null || !this.canSubmit()) {
      return;
    }
    await this.play(() => this.api.setCoverage(this.data().categoryId, weeks));
  }

  async withdraw(): Promise<void> {
    await this.play(() => this.api.withdrawCoverage(this.data().categoryId));
  }

  private async play(gesture: () => Promise<void>): Promise<void> {
    await this.gesture.run('La couverture n’a pas pu être enregistrée.', async () => {
      await gesture();
      this.ref.close(true);
    });
  }
}
