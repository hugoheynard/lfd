import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieShopSkuPieces } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { PanelGesture } from '../data/gestures';
import { SuppliersService } from '../data/suppliers.service';

export interface SupplierPackPanelData {
  readonly supplierId: string;
  readonly supplierName: string;
}

/** Une ligne en cours de saisie ; `key` la suit quand on en retire une autre. */
interface PackLineDraft {
  readonly key: number;
  readonly sku: string;
  readonly pieces: number | null;
}

/**
 * **Déclarer un carton fournisseur** (`plan-stock.md`, § 4.2) : uni, ou un
 * assortiment de tailles. Ferme sur son identifiant.
 */
@Component({
  selector: 'app-supplier-pack-panel',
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
  templateUrl: './supplier-pack-panel.html',
  styleUrl: './supplier-pack-panel.scss',
})
export class SupplierPackPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SuppliersService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  private nextKey = 1;

  readonly data = input.required<SupplierPackPanelData>();
  protected readonly gesture = new PanelGesture();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly reference = signal('');
  readonly barcode = signal('');
  readonly lines = signal<readonly PackLineDraft[]>([{ key: 0, sku: '', pieces: null }]);

  /** Le contenu complet, ou `null` tant qu'une ligne est à moitié saisie. */
  private readonly content = computed<readonly FolieShopSkuPieces[] | null>(() => {
    const content = this.lines().flatMap(({ sku, pieces }) =>
      sku.trim() === '' || pieces === null ? [] : [{ sku: sku.trim().toUpperCase(), pieces }],
    );
    return content.length === this.lines().length ? content : null;
  });
  readonly canSubmit = computed(
    () => this.reference().trim() !== '' && this.content() !== null && !this.gesture.busy(),
  );

  add(): void {
    this.lines.update((lines) => [...lines, { key: this.nextKey, sku: '', pieces: null }]);
    this.nextKey += 1;
  }

  remove(key: number): void {
    this.lines.update((lines) => lines.filter((line) => line.key !== key));
  }

  edit(key: number, change: Partial<Omit<PackLineDraft, 'key'>>): void {
    this.lines.update((lines) =>
      lines.map((line) => (line.key === key ? { ...line, ...change } : line)),
    );
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const lines = this.content();
    if (lines === null || !this.canSubmit()) {
      return;
    }
    const barcode = this.barcode().trim();
    const payload = {
      supplierId: this.data().supplierId,
      reference: this.reference().trim(),
      barcode: barcode === '' ? null : barcode,
      lines,
    };
    await this.gesture.run('Le carton n’a pas pu être créé.', async () => {
      const { id } = await sentOnce(this.intents, 'declare-pack', (key) =>
        this.api.declarePack(payload, key),
      );
      this.ref.close(id);
    });
  }
}
