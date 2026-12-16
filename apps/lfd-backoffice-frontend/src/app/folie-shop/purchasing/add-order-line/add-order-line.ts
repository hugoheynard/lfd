import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  FolieShopPurchaseOrderView,
  FolieShopSupplierPackView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { PageGestures } from '../data/gestures';
import { contentLabel } from '../data/order-words';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { SuppliersService } from '../data/suppliers.service';

export type LineMode = 'pieces' | 'packs';

const MODES: readonly FoldSelectOption<LineMode>[] = [
  { value: 'pieces', label: 'À la pièce' },
  { value: 'packs', label: 'Par carton' },
];

/**
 * **Ajouter une ligne à un brouillon** (`plan-stock.md`, § 4.3), en pièces
 * d'un article ou en cartons du fournisseur. Les cartons ne se lisent qu'au
 * choix « Par carton ».
 */
@Component({
  selector: 'app-add-order-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './add-order-line.html',
  styleUrl: './add-order-line.scss',
})
export class AddOrderLine {
  private readonly orders = inject(PurchaseOrdersService);
  private readonly suppliers = inject(SuppliersService);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();

  readonly order = input.required<FolieShopPurchaseOrderView>();
  readonly added = output();

  protected readonly modes = MODES;
  protected readonly mode = signal<LineMode>('pieces');
  /** `null` : pas encore lus. */
  protected readonly packs = signal<readonly FolieShopSupplierPackView[] | null>(null);
  protected readonly packsFailed = signal(false);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sku = signal('');
  readonly packId = signal<string | null>(null);
  readonly count = signal<number | null>(null);

  protected readonly packOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    (this.packs() ?? []).map(({ id, reference, lines }) => ({
      value: id,
      label: `${reference} — ${contentLabel(lines)}`,
    })),
  );
  protected readonly packHint = computed(() =>
    this.packs()?.length === 0
      ? 'Ce fournisseur n’a aucun carton : déclarez-en un sur sa fiche.'
      : undefined,
  );
  readonly canAdd = computed(() => {
    const chosen = this.mode() === 'pieces' ? this.sku().trim() !== '' : this.packId() !== null;
    return chosen && this.count() !== null && !this.gestures.busy();
  });

  async chooseMode(mode: LineMode): Promise<void> {
    this.mode.set(mode);
    if (mode === 'packs' && this.packs() === null) {
      await this.loadPacks();
    }
  }

  async loadPacks(): Promise<void> {
    this.packsFailed.set(false);
    try {
      this.packs.set(await this.suppliers.packs(this.order().supplierId, 'active'));
    } catch {
      this.packsFailed.set(true);
    }
  }

  async add(): Promise<void> {
    const count = this.count();
    if (count === null || !this.canAdd()) {
      return;
    }
    const done = await this.gestures.run(
      'Ligne ajoutée.',
      'La ligne n’a pas pu être ajoutée.',
      () => sentOnce(this.intents, this.order().id, (key) => this.send(count, key)),
    );
    if (done) {
      this.sku.set('');
      this.packId.set(null);
      this.count.set(null);
      this.added.emit();
    }
  }

  private send(count: number, key: string): Promise<unknown> {
    const { id } = this.order();
    const packId = this.packId();
    return this.mode() === 'packs' && packId !== null
      ? this.orders.addPackLine(id, { packId, packCount: count }, key)
      : this.orders.addPieceLine(id, { sku: this.sku().trim().toUpperCase(), pieces: count }, key);
  }
}
