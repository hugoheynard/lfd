import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieShopMeasurementInput,
  FolieShopSizeChartView,
  FolieShopSizeView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import {
  draftOf,
  EMPTY_LOCALIZED_DRAFT,
  inputOf,
  sameDraft,
  type LocalizedDraft,
} from '../data/localized-draft';
import { SizeChartsService } from '../data/size-charts.service';
import { LocalizedTextFields } from '../localized-text-fields/localized-text-fields';
import { ReferenceLifecycle } from '../reference-lifecycle/reference-lifecycle';
import { SizeMeasurementsEditor } from '../size-measurements-editor/size-measurements-editor';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<FolieShopSizeView>[] = [
  { key: 'code', label: 'Code', value: (row) => row.code },
  { key: 'label', label: 'Libellé', value: (row) => row.label?.fr ?? '—' },
  { key: 'guide', label: 'Mesures', numeric: true, value: (row) => row.measurements.length },
  { key: 'state', label: 'État', value: (row) => (row.retired ? 'Retirée' : 'En service') },
  { key: 'actions', label: 'Actions' },
];

/** L'ordre des codes après avoir déplacé la taille `index` d'un cran (`-1` monte). */
export function movedCodes(
  sizes: readonly FolieShopSizeView[],
  index: number,
  step: -1 | 1,
): string[] {
  const codes = sizes.map((size) => size.code);
  const target = index + step;
  if (target < 0 || target >= codes.length) {
    return codes;
  }
  [codes[index], codes[target]] = [codes[target] ?? '', codes[index] ?? ''];
  return codes;
}

/**
 * **Une grille de tailles** (`plan-catalogue.md`, § 5.1, § 5.7) : son nom, ses
 * tailles dans l'ordre de la boutique (ranger, ajouter, retirer, restaurer),
 * le guide des mesures de chacune, et son cycle de vie. Une grille archivée
 * ne se modifie plus : le domaine le refuse, l'écran ne le propose pas.
 *
 * À l'ouverture : **1 appel** (la grille, tailles et mesures comprises).
 * Chaque geste relit la grille : un appel de plus.
 */
@Component({
  selector: 'app-size-chart-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    LocalizedTextFields,
    ReferenceLifecycle,
    SizeMeasurementsEditor,
  ],
  templateUrl: './size-chart-page.html',
  styleUrl: './size-chart-page.scss',
})
export class SizeChartPage {
  private readonly api = inject(SizeChartsService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopSizeView): string => row.code;

  protected readonly state = signal<LoadState>('loading');
  protected readonly chart = signal<FolieShopSizeChartView | null>(null);
  /** Les saisies — publiques pour que la spec joue les gestes sans le DOM de fold. */
  readonly draftName = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly newCode = signal('');
  readonly newLabel = signal('');
  /** Le geste en cours : un seul à la fois sur la grille. */
  protected readonly busy = signal(false);

  protected readonly archived = computed(() => this.chart()?.status === 'archived');
  protected readonly editable = computed(
    () => this.permissions.can('folie_shop_catalogue:write') && !this.archived(),
  );
  protected readonly canManage = computed(() => this.permissions.can('folie_shop_catalogue:write'));
  protected readonly title = computed(() => this.chart()?.name.fr ?? 'Grille de tailles');
  protected readonly nameChanged = computed(() => {
    const chart = this.chart();
    return chart !== null && !sameDraft(draftOf(chart.name), this.draftName());
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected sizeOf(row: FolieShopSizeView): FolieShopSizeView {
    return row;
  }

  protected indexOf(size: FolieShopSizeView): number {
    return this.chart()?.sizes.findIndex((candidate) => candidate.code === size.code) ?? -1;
  }

  protected isLast(size: FolieShopSizeView): boolean {
    return this.indexOf(size) === (this.chart()?.sizes.length ?? 0) - 1;
  }

  async rename(): Promise<void> {
    await this.run('Nom enregistré.', 'Le nom n’a pas pu être enregistré.', () =>
      this.api.rename(this.id(), inputOf(this.draftName())),
    );
  }

  async addSize(): Promise<void> {
    const code = this.newCode().trim();
    if (code === '') {
      return;
    }
    const label = this.newLabel().trim();
    const done = await this.run('Taille ajoutée.', 'La taille n’a pas pu être ajoutée.', () =>
      this.api.addSize(this.id(), { code, ...(label === '' ? {} : { label: { fr: label } }) }),
    );
    if (done) {
      this.newCode.set('');
      this.newLabel.set('');
    }
  }

  async move(size: FolieShopSizeView, step: -1 | 1): Promise<void> {
    const chart = this.chart();
    if (chart === null) {
      return;
    }
    const codes = movedCodes(chart.sizes, this.indexOf(size), step);
    await this.run(null, 'Les tailles n’ont pas pu être rangées.', () =>
      this.api.reorder(this.id(), codes),
    );
  }

  async toggleRetired(size: FolieShopSizeView): Promise<void> {
    await this.run(
      size.retired ? `Taille ${size.code} restaurée.` : `Taille ${size.code} retirée.`,
      'La taille n’a pas pu être modifiée.',
      () =>
        size.retired
          ? this.api.restoreSize(this.id(), size.code)
          : this.api.retireSize(this.id(), size.code),
    );
  }

  async saveMeasurements(
    size: FolieShopSizeView,
    measurements: readonly FolieShopMeasurementInput[],
  ): Promise<void> {
    await this.run(
      `Guide de la taille ${size.code} enregistré.`,
      'Le guide des mesures n’a pas pu être enregistré.',
      () => this.api.setMeasurements(this.id(), size.code, measurements),
    );
  }

  async archive(): Promise<void> {
    await this.run('Grille archivée.', 'La grille n’a pas pu être archivée.', () =>
      this.api.archive(this.id()),
    );
  }

  async restore(): Promise<void> {
    await this.run('Grille restaurée.', 'La grille n’a pas pu être restaurée.', () =>
      this.api.restore(this.id()),
    );
  }

  async remove(): Promise<void> {
    try {
      await this.api.remove(this.id());
      this.notify.success('Grille supprimée.');
      await this.router.navigate(['/folie-shop/tailles']);
    } catch (error) {
      this.notify.refused(error, 'La grille n’a pas pu être supprimée.');
    }
  }

  /**
   * Un geste, puis la grille relue. Le refus de l'API est montré tel quel :
   * ses messages sont écrits pour l'équipe. Rend `true` si le geste a abouti.
   */
  private async run(
    success: string | null,
    fallback: string,
    gesture: () => Promise<void>,
  ): Promise<boolean> {
    if (this.busy()) {
      return false;
    }
    this.busy.set(true);
    try {
      await gesture();
      if (success !== null) {
        this.notify.success(success);
      }
      await this.refresh();
      return true;
    } catch (error) {
      this.notify.refused(error, fallback);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.apply(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'La grille n’a pas pu être relue.');
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.apply(await this.api.one(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private apply(chart: FolieShopSizeChartView): void {
    this.chart.set(chart);
    this.draftName.set(draftOf(chart.name));
  }
}
