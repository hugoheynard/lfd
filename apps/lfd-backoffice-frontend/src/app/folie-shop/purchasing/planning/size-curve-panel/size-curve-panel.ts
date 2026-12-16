import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopSizeWeight } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
  type FoldSelectOption,
} from 'fold-ng';

import { PanelGesture } from '../../data/gestures';
import { PlanningService } from '../data/planning.service';
import { ProductChoices, sizeSets } from '../data/product-choices';

export interface SizeCurvePanelData {
  readonly categoryId: string;
  readonly name: string;
  /** `null` : pas encore réglée. */
  readonly weights: readonly FolieShopSizeWeight[] | null;
}

/** Une taille en cours de saisie ; `key` la suit quand on en retire une autre. */
interface SizeDraft {
  readonly key: number;
  readonly sizeCode: string;
  readonly weight: number | null;
}

function drafted(weights: readonly Omit<SizeDraft, 'key'>[]): readonly SizeDraft[] {
  return weights.map((weight, key) => ({ ...weight, key }));
}

/**
 * **La courbe de tailles d'une catégorie** (`plan-stock.md`, § 10.3 bis) : sur
 * combien de pièces on prend combien de chaque taille. Elle sert tant qu'aucune
 * saison passée n'en donne une. Une taille qu'on n'achète pas ne s'écrit pas :
 * une part vide ne part pas. Le geste pose la courbe entière.
 *
 * À l'ouverture : **1 appel** par 200 produits, pour partir de tailles connues.
 */
@Component({
  selector: 'app-size-curve-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './size-curve-panel.html',
  styleUrl: './size-curve-panel.scss',
})
export class SizeCurvePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(PlanningService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly choices = new ProductChoices();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<SizeCurvePanelData>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sizes = linkedSignal<readonly SizeDraft[]>(() =>
    drafted(this.data().weights ?? [{ sizeCode: '', weight: null }]),
  );

  private readonly known = computed(() =>
    sizeSets(this.choices.products(), this.data().categoryId),
  );
  protected readonly sizeOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.known().map(({ key, label }) => ({ value: key, label })),
  );
  private readonly weights = computed<readonly FolieShopSizeWeight[]>(() =>
    this.sizes().flatMap(({ sizeCode, weight }) =>
      sizeCode.trim() === '' || weight === null ? [] : [{ sizeCode: sizeCode.trim(), weight }],
    ),
  );
  /** Une part sans taille ne dit pas à quoi elle va. */
  private readonly orphan = computed(() =>
    this.sizes().some(({ sizeCode, weight }) => sizeCode.trim() === '' && weight !== null),
  );
  readonly canSubmit = computed(
    () => this.weights().length > 0 && !this.orphan() && !this.gesture.busy(),
  );

  /** Reprend les tailles d'un produit, en gardant les parts déjà saisies. */
  startFrom(key: string): void {
    const sizes = this.known().find((set) => set.key === key)?.sizes ?? [];
    const typed = new Map(this.sizes().map(({ sizeCode, weight }) => [sizeCode.trim(), weight]));
    this.sizes.set(
      drafted(sizes.map((sizeCode) => ({ sizeCode, weight: typed.get(sizeCode) ?? null }))),
    );
  }

  add(): void {
    this.sizes.update((sizes) => [
      ...sizes,
      { key: Math.max(-1, ...sizes.map(({ key }) => key)) + 1, sizeCode: '', weight: null },
    ]);
  }

  remove(key: number): void {
    this.sizes.update((sizes) => sizes.filter((size) => size.key !== key));
  }

  edit(key: number, change: Partial<Omit<SizeDraft, 'key'>>): void {
    this.sizes.update((sizes) =>
      sizes.map((size) => (size.key === key ? { ...size, ...change } : size)),
    );
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (this.canSubmit()) {
      await this.play(() => this.api.setSizeCurve(this.data().categoryId, this.weights()));
    }
  }

  async withdraw(): Promise<void> {
    await this.play(() => this.api.withdrawSizeCurve(this.data().categoryId));
  }

  private async play(gesture: () => Promise<void>): Promise<void> {
    await this.gesture.run('La courbe de tailles n’a pas pu être enregistrée.', async () => {
      await gesture();
      this.ref.close(true);
    });
  }
}
