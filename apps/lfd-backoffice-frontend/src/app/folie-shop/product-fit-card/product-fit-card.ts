import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  FolieShopGarmentVocabulary,
  FolieShopProductView,
  FolieShopSizeChartView,
  SetFolieShopFitPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { playProductGesture } from '../data/product-gesture';
import { ProductsService } from '../data/products.service';

/**
 * La coupe et le mannequin saisis → ce que l'API reçoit ; `null` si le
 * mannequin n'est dit qu'à moitié (une taille sans hauteur, ou l'inverse).
 */
export function fitPayloadOf(
  fit: string | null,
  sizeId: string | null,
  heightCm: number | null,
): SetFolieShopFitPayload | null {
  if (sizeId === null && heightCm === null) {
    return { fit, model: null };
  }
  if (sizeId === null || heightCm === null) {
    return null;
  }
  return { fit, model: { sizeId, heightCm } };
}

/**
 * **La coupe et le mannequin** (`plan-catalogue.md`, § 5.5) : une coupe de la
 * liste fermée, et la taille que porte le mannequin avec sa hauteur. La
 * taille se prend dans la grille du produit, retirées exclues ; sans grille,
 * pas de mannequin. Joue son geste elle-même.
 */
@Component({
  selector: 'app-product-fit-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './product-fit-card.html',
  styleUrl: './product-fit-card.scss',
})
export class ProductFitCard {
  private readonly api = inject(ProductsService);
  private readonly notify = inject(NotifyService);

  readonly product = input.required<FolieShopProductView>();
  /** La grille du produit ; `null` : il n'en a pas. */
  readonly chart = input<FolieShopSizeChartView | null>(null);
  readonly vocabulary = input.required<FolieShopGarmentVocabulary>();
  readonly editable = input(false);

  readonly changed = output();

  protected readonly busy = signal(false);
  /** Les saisies — publiques pour que la spec joue le geste sans le DOM de fold. */
  readonly fit = signal<string | null>(null);
  readonly sizeId = signal<string | null>(null);
  readonly heightCm = signal<number | null>(null);

  protected readonly fitOptions = computed(() =>
    this.vocabulary().fits.map((fit) => ({ value: fit.code, label: fit.label })),
  );
  protected readonly sizeOptions = computed(() =>
    (this.chart()?.sizes ?? [])
      .filter((size) => !size.retired)
      .map((size) => ({ value: size.id, label: size.label?.fr ?? size.code })),
  );
  protected readonly payload = computed(() =>
    fitPayloadOf(this.fit(), this.sizeId(), this.heightCm()),
  );

  constructor() {
    effect(() => {
      const fitting = this.product().fitting;
      this.fit.set(fitting.fit);
      this.sizeId.set(fitting.model?.sizeId ?? null);
      this.heightCm.set(fitting.model?.heightCm ?? null);
    });
  }

  async save(): Promise<void> {
    const payload = this.payload();
    if (payload === null) {
      return;
    }
    await playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success: 'Coupe enregistrée.',
      fallback: 'La coupe n’a pas pu être enregistrée.',
      gesture: () => this.api.setFit(this.product().id, payload),
      done: () => this.changed.emit(),
    });
  }
}
