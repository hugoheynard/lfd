import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopCountCadenceView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import { CycleCountService } from '../data/cycle-count.service';

export interface CountCadencePanelData {
  readonly cadence: FolieShopCountCadenceView;
}

/** Le plus de mois entre deux comptages (`MONTHS_MAX` du serveur, vérifié le 2026-12-16). */
const MONTHS_MAX = 24;

function isMonths(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= MONTHS_MAX;
}

/**
 * **Tous les combien compter** (`plan-stock.md`, § 10.4), une seule fois pour
 * toute la Folie Shop : plus un article se vend, plus il se compte souvent.
 * Se ferme sur les nouvelles fréquences.
 */
@Component({
  selector: 'app-count-cadence-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './count-cadence-panel.html',
  styleUrl: './count-cadence-panel.scss',
})
export class CountCadencePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(CycleCountService);
  private readonly ref = inject<FoldPanelRef<FolieShopCountCadenceView>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<CountCadencePanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly often = linkedSignal<number | null>(() => this.data().cadence.aMonths);
  readonly sometimes = linkedSignal<number | null>(() => this.data().cadence.bMonths);
  readonly rarely = linkedSignal<number | null>(() => this.data().cadence.cMonths);

  protected readonly max = MONTHS_MAX;
  private readonly entered = computed<FolieShopCountCadenceView | null>(() => {
    const [aMonths, bMonths, cMonths] = [this.often(), this.sometimes(), this.rarely()];
    return isMonths(aMonths) && isMonths(bMonths) && isMonths(cMonths)
      ? { aMonths, bMonths, cMonths }
      : null;
  });
  protected readonly problem = computed(() => {
    const entered = this.entered();
    if (entered === null) {
      return `Des nombres entiers de mois, de 1 à ${String(MONTHS_MAX)}.`;
    }
    return entered.aMonths > entered.bMonths || entered.bMonths > entered.cMonths
      ? 'Un article qui se vend davantage se compte au moins aussi souvent qu’un autre.'
      : null;
  });
  readonly canSubmit = computed(() => {
    const [entered, { cadence }] = [this.entered(), this.data()];
    return (
      entered !== null &&
      this.problem() === null &&
      (entered.aMonths !== cadence.aMonths ||
        entered.bMonths !== cadence.bMonths ||
        entered.cMonths !== cadence.cMonths) &&
      !this.gesture.busy()
    );
  });

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const cadence = this.entered();
    if (cadence === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('Les fréquences n’ont pas pu être enregistrées.', async () => {
      await this.api.setCadence(cadence);
      this.ref.close(cadence);
    });
  }
}
