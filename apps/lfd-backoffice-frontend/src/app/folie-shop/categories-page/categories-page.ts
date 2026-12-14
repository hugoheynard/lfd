import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  FOLIE_SHOP_VARIANT_AXES,
  type FolieShopCategoryNode,
  type FolieShopListedStatus,
  type FolieShopVariantAxis,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldFieldsetComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPopoverComponent,
  FoldPopoverTriggerDirective,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { GestureIntents } from '../../shared/gesture-intents';
import { CategoriesService } from '../data/categories.service';
import {
  AXIS_LABELS,
  flattenTree,
  parentOptions,
  templateSummary,
  type CategoryRow,
} from '../data/category-tree';
import { inputOf } from '../data/localized-draft';
import { statusTabs } from '../data/reference-status';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<CategoryRow>[] = [
  { key: 'name', label: 'Nom' },
  { key: 'slug', label: 'Adresse', value: (row) => row.node.slug },
  { key: 'rank', label: 'Rang', numeric: true, value: (row) => row.node.rank },
  {
    key: 'template',
    label: 'Exige',
    value: (row) =>
      templateSummary(row.node.template.requiredAxes, row.node.template.requiresComposition),
  },
  {
    key: 'parcel',
    label: 'Colis par défaut',
    value: (row) => (row.node.template.defaultParcel === null ? '—' : 'Oui'),
  },
];

/** Le sujet de l'intention de déclarer : un seul popover, un seul geste à la fois. */
const DECLARE_SUBJECT = 'declare-category';

/**
 * **L'arbre des catégories** de la Folie Shop (`plan-catalogue.md`, § 5.3) :
 * chaque catégorie sous son parent, rangée par rang puis par nom, avec ce que
 * son gabarit exige. « Nouvelle catégorie » (nom, parent, adresse, axes,
 * composition) mène à la catégorie, où se règlent le colis, le rang et le
 * référencement.
 *
 * À l'ouverture : **1 appel** (l'arbre de l'onglet, rendu entier par l'API).
 * Changer d'onglet en refait un ; les parents proposés viennent du même arbre.
 */
@Component({
  selector: 'app-categories-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldFieldsetComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPopoverComponent,
    FoldPopoverTriggerDirective,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './categories-page.html',
  styleUrl: './categories-page.scss',
})
export class CategoriesPage {
  private readonly api = inject(CategoriesService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly columns = COLUMNS;
  protected readonly tabs = statusTabs('Archivées');
  protected readonly axes = FOLIE_SHOP_VARIANT_AXES;
  protected readonly axisLabels = AXIS_LABELS;
  protected readonly rowKey = (row: CategoryRow): string => row.node.id;

  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly state = signal<LoadState>('loading');
  protected readonly tree = signal<readonly FolieShopCategoryNode[]>([]);
  protected readonly rows = computed(() => flattenTree(this.tree()));
  protected readonly parents = computed(() => parentOptions(this.tree()));
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_catalogue:write'));

  protected readonly declareOpen = signal(false);
  /** Le popover — publics pour que la spec joue le geste sans le DOM projeté. */
  readonly draftName = signal('');
  readonly draftParent = signal<string | null>(null);
  readonly draftSlug = signal('');
  readonly draftAxes = signal<readonly FolieShopVariantAxis[]>([]);
  readonly draftComposition = signal(false);
  protected readonly declaring = signal(false);
  protected readonly canDeclare = computed(
    () => this.draftName().trim() !== '' && this.draftSlug().trim() !== '' && !this.declaring(),
  );

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      this.tree.set(await this.api.tree(this.tab()));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async showTab(tab: FolieShopListedStatus): Promise<void> {
    this.tab.set(tab);
    await this.reload();
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: CategoryRow): CategoryRow {
    return row;
  }

  protected open(row: CategoryRow): void {
    void this.router.navigate(['/folie-shop/categories', row.node.id]);
  }

  setAxis(axis: FolieShopVariantAxis, on: boolean): void {
    this.draftAxes.update((axes) =>
      on ? [...axes.filter((a) => a !== axis), axis] : axes.filter((a) => a !== axis),
    );
  }

  async declare(): Promise<void> {
    if (!this.canDeclare()) {
      return;
    }
    this.declaring.set(true);
    try {
      const created = await this.api.declare(
        {
          name: inputOf({ fr: this.draftName(), en: '', it: '' }),
          parentId: this.draftParent(),
          slug: this.draftSlug().trim(),
          template: {
            requiredAxes: FOLIE_SHOP_VARIANT_AXES.filter((axis) => this.draftAxes().includes(axis)),
            requiresComposition: this.draftComposition(),
            defaultParcel: null,
          },
        },
        this.intents.keyFor(DECLARE_SUBJECT),
      );
      this.intents.done(DECLARE_SUBJECT);
      this.declareOpen.set(false);
      this.resetDraft();
      await this.router.navigate(['/folie-shop/categories', created.id]);
    } catch (error) {
      this.notify.refused(error, 'La catégorie n’a pas pu être déclarée.');
    } finally {
      this.declaring.set(false);
    }
  }

  private resetDraft(): void {
    this.draftName.set('');
    this.draftParent.set(null);
    this.draftSlug.set('');
    this.draftAxes.set([]);
    this.draftComposition.set(false);
  }
}
