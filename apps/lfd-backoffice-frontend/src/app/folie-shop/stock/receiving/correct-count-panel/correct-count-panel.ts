import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopArticleLabelView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import { namedSku } from '../../data/article-name';
import { ReceiptsService } from '../data/receipts.service';

/** Le plus qu'un article se compte (`COUNT_MAX` du serveur) : un code-barres tapé ici le dépasse. */
const COUNT_MAX = 1_000_000;

export interface CorrectCountPanelData {
  readonly receiptId: string;
  /** `null` : un article à désigner. */
  readonly sku: string | null;
  readonly article: FolieShopArticleLabelView | null;
  readonly good: number;
  readonly damaged: number;
}

/**
 * **Compter un article à la main** (`plan-stock.md`, § 5.6) : le total de
 * l'article, bonnes et abîmées. Il remplace ce que les lectures ont donné.
 */
@Component({
  selector: 'app-correct-count-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './correct-count-panel.html',
  styleUrl: './correct-count-panel.scss',
})
export class CorrectCountPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(ReceiptsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<CorrectCountPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sku = linkedSignal(() => this.data().sku ?? '');
  readonly good = linkedSignal<number | null>(() => this.data().good);
  readonly damaged = linkedSignal<number | null>(() => this.data().damaged);

  protected readonly max = COUNT_MAX;
  protected readonly title = computed(() =>
    this.data().sku === null ? 'Compter un autre article' : 'Corriger le compté',
  );
  protected readonly subtitle = computed(() => {
    const { sku, article } = this.data();
    return sku === null ? '' : namedSku(sku, article);
  });
  readonly canSubmit = computed(() => {
    const { sku, good, damaged } = this.data();
    return (
      this.sku().trim() !== '' &&
      isCount(this.good()) &&
      isCount(this.damaged()) &&
      (this.sku() !== sku || this.good() !== good || this.damaged() !== damaged) &&
      !this.gesture.busy()
    );
  });

  protected cancel(): void {
    this.ref.close();
  }

  /** Les références du catalogue sont en majuscules : une saisie en minuscules les retrouve. */
  async submit(): Promise<void> {
    const good = this.good();
    const damaged = this.damaged();
    if (good === null || damaged === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('Le compté n’a pas pu être enregistré.', async () => {
      await this.api.setCount(this.data().receiptId, this.sku().trim().toUpperCase(), {
        good,
        damaged,
      });
      this.ref.close(true);
    });
  }
}

function isCount(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= COUNT_MAX;
}
