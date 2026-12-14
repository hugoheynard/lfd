import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  DeclareFolieShopProductAxesPayload,
  FolieShopColourView,
  FolieShopProductView,
  FolieShopSizeChartView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldMultiselectComponent,
} from 'fold-ng';

/**
 * Un format en cours de saisie : celui du produit garde son `id` et ses
 * traductions, un neuf n'a qu'un libellé français.
 */
export interface FormatDraft {
  readonly id: string | null;
  readonly fr: string;
  readonly en?: string;
  readonly it?: string;
}

export interface AxesDraft {
  readonly sizeChartId: string | null;
  readonly colourIds: readonly string[];
  readonly formats: readonly FormatDraft[];
}

export function axesDraftOf(product: FolieShopProductView): AxesDraft {
  return {
    sizeChartId: product.axes.sizeChartId,
    colourIds: product.axes.colourIds,
    formats: product.axes.formats.map((format) => ({ id: format.id, ...format.label })),
  };
}

/** Ce que l'API reçoit : les trois axes entiers, les formats dans l'ordre de la saisie. */
export function axesPayloadOf(draft: AxesDraft): DeclareFolieShopProductAxesPayload {
  return {
    sizeChartId: draft.sizeChartId,
    colourIds: draft.colourIds,
    formats: draft.formats.map(({ id, fr, en, it }) => ({
      ...(id === null ? {} : { id }),
      label: {
        fr: fr.trim(),
        ...(en === undefined ? {} : { en }),
        ...(it === undefined ? {} : { it }),
      },
    })),
  };
}

function sameAxes(a: AxesDraft, b: AxesDraft): boolean {
  return JSON.stringify(axesPayloadOf(a)) === JSON.stringify(axesPayloadOf(b));
}

/**
 * **Les axes d'un produit** (`plan-catalogue.md`, § 5.4, § 9.3) : une grille
 * de tailles, des couleurs, des formats — chacun facultatif. Retirer un axe
 * ou une valeur qu'une déclinaison utilise est refusé par le domaine, dans ses
 * mots ; les déclinaisons existantes ne bougent pas quand un axe s'ajoute.
 */
@Component({
  selector: 'app-product-axes-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldMultiselectComponent,
  ],
  templateUrl: './product-axes-card.html',
  styleUrl: './product-axes-card.scss',
})
export class ProductAxesCard {
  readonly product = input.required<FolieShopProductView>();
  /** Les grilles et couleurs en service : celles qu'on peut choisir. */
  readonly charts = input.required<readonly FolieShopSizeChartView[]>();
  readonly colours = input.required<readonly FolieShopColourView[]>();
  readonly editable = input(false);
  readonly busy = input(false);

  readonly save = output<DeclareFolieShopProductAxesPayload>();

  /** Publique pour que la spec joue la saisie sans le DOM de fold. */
  readonly draft = signal<AxesDraft>({ sizeChartId: null, colourIds: [], formats: [] });
  readonly newFormat = signal('');

  protected readonly chartOptions = computed(() =>
    this.charts().map((chart) => ({ value: chart.id, label: chart.name.fr })),
  );
  protected readonly colourOptions = computed(() =>
    this.colours().map((colour) => ({ value: colour.id, label: colour.name.fr })),
  );
  protected readonly changed = computed(() => !sameAxes(axesDraftOf(this.product()), this.draft()));

  constructor() {
    effect(() => this.draft.set(axesDraftOf(this.product())));
  }

  setChart(sizeChartId: string | null): void {
    this.draft.update((draft) => ({ ...draft, sizeChartId }));
  }

  setColours(colourIds: readonly string[]): void {
    this.draft.update((draft) => ({ ...draft, colourIds }));
  }

  renameFormat(index: number, fr: string): void {
    this.draft.update((draft) => ({
      ...draft,
      formats: draft.formats.map((format, i) => (i === index ? { ...format, fr } : format)),
    }));
  }

  removeFormat(index: number): void {
    this.draft.update((draft) => ({
      ...draft,
      formats: draft.formats.filter((_, i) => i !== index),
    }));
  }

  addFormat(): void {
    const fr = this.newFormat().trim();
    if (fr === '') {
      return;
    }
    this.draft.update((draft) => ({ ...draft, formats: [...draft.formats, { id: null, fr }] }));
    this.newFormat.set('');
  }

  submit(): void {
    this.save.emit(axesPayloadOf(this.draft()));
  }
}
