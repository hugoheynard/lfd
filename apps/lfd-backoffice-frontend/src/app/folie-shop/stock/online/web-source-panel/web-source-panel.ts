import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopWebSourceView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import { WebSourcesService } from '../data/web-sources.service';

/** Ce que l'agrégat accepte (`PRIORITY_MAX`, `SAFETY_MAX`, vérifié le 2026-12-16). */
const PRIORITY_MAX = 1000;
const SAFETY_MAX = 10_000;

export interface WebSourcePanelData {
  readonly shop: FolieShopWebSourceView;
}

function isBetween(value: number | null, min: number, max: number): value is number {
  return value !== null && Number.isInteger(value) && value >= min && value <= max;
}

/**
 * **Ouvrir une boutique à la vente en ligne, ou la fermer** (`plan-stock.md`,
 * § 7.4). Le geste pose le réglage entier : ce que l'écran cache, parce que la
 * boutique est fermée, part tel qu'il était. Se ferme sur `true`.
 */
@Component({
  selector: 'app-web-source-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './web-source-panel.html',
  styleUrl: './web-source-panel.scss',
})
export class WebSourcePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(WebSourcesService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<WebSourcePanelData>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly pickup = linkedSignal(() => this.data().shop.pickup);
  readonly shipping = linkedSignal(() => this.data().shop.shipping);
  readonly priority = linkedSignal<number | null>(() => this.data().shop.priority);
  readonly safetyStock = linkedSignal<number | null>(() => this.data().shop.safetyStock);

  protected readonly priorityMax = PRIORITY_MAX;
  protected readonly safetyMax = SAFETY_MAX;
  /** Un service qu'on retire. */
  protected readonly closing = computed(() => {
    const { shop } = this.data();
    return (shop.pickup && !this.pickup()) || (shop.shipping && !this.shipping());
  });
  private readonly settings = computed(() => {
    const { shop } = this.data();
    const [pickup, shipping] = [this.pickup(), this.shipping()];
    const priority = shipping ? this.priority() : shop.priority;
    const safetyStock = pickup || shipping ? this.safetyStock() : shop.safetyStock;
    return isBetween(priority, 1, PRIORITY_MAX) && isBetween(safetyStock, 0, SAFETY_MAX)
      ? { pickup, shipping, priority, safetyStock }
      : null;
  });
  readonly canSubmit = computed(() => {
    const [next, { shop }] = [this.settings(), this.data()];
    const changed =
      next !== null &&
      (next.pickup !== shop.pickup ||
        next.shipping !== shop.shipping ||
        next.priority !== shop.priority ||
        next.safetyStock !== shop.safetyStock);
    return changed && !this.gesture.busy();
  });

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const settings = this.settings();
    if (settings === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('Le réglage n’a pas pu être enregistré.', async () => {
      await this.api.configure(this.data().shop.locationId, settings);
      this.ref.close(true);
    });
  }
}
