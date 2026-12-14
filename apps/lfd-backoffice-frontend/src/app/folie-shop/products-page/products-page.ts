import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  DraftFolieShopProductPayload,
  FolieShopCategoryNode,
  FolieShopColourView,
  FolieShopProductStatus,
  FolieShopProductSummaryView,
  FolieShopSizeChartView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldMultiselectComponent,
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
import { flattenTree, parentOptions } from '../data/category-tree';
import { ColoursService } from '../data/colours.service';
import { formatLabelsOf, PRODUCT_STATUS_TABS } from '../data/product-status';
import { ProductsService } from '../data/products.service';
import { SizeChartsService } from '../data/size-charts.service';

type LoadState = 'loading' | 'error' | 'ready';

/** Le sujet de l'intention de créer : un seul popover, un seul geste à la fois. */
const DRAFT_SUBJECT = 'draft-product';

/**
 * **Les produits** de la Folie Shop (`plan-catalogue.md`, § 5.4, § 8.0) : un
 * onglet par statut, filtrés par catégorie. « Nouveau produit » crée un
 * brouillon avec ses axes (grille, couleurs, formats) — sans axe, il naît avec
 * sa déclinaison unique — et mène à sa fiche.
 *
 * À l'ouverture : **2 appels** — les produits de l'onglet, et l'arbre des
 * catégories en service (le filtre et le nom de la colonne). Changer d'onglet
 * ou de catégorie relit les produits seuls. Les grilles et les couleurs ne se
 * lisent qu'à l'ouverture du formulaire de création (2 appels, une fois).
 */
@Component({
  selector: 'app-products-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldMultiselectComponent,
    FoldPageLayoutComponent,
    FoldPopoverComponent,
    FoldPopoverTriggerDirective,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './products-page.html',
  styleUrl: './products-page.scss',
})
export class ProductsPage {
  private readonly api = inject(ProductsService);
  private readonly categoriesApi = inject(CategoriesService);
  private readonly chartsApi = inject(SizeChartsService);
  private readonly coloursApi = inject(ColoursService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly tabs = PRODUCT_STATUS_TABS;
  protected readonly rowKey = (row: FolieShopProductSummaryView): string => row.id;

  readonly tab = signal<FolieShopProductStatus>('draft');
  readonly categoryFilter = signal<string | null>(null);
  protected readonly state = signal<LoadState>('loading');
  protected readonly products = signal<readonly FolieShopProductSummaryView[]>([]);
  protected readonly tree = signal<readonly FolieShopCategoryNode[]>([]);
  /** L'arbre n'a pas pu être lu : la liste reste, le filtre et la colonne se taisent. */
  protected readonly treeFailed = signal(false);
  protected readonly categories = computed(() => parentOptions(this.tree()));
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_catalogue:write'));

  protected readonly columns = computed<readonly FoldTableColumn<FolieShopProductSummaryView>[]>(
    () => {
      const names = new Map(flattenTree(this.tree()).map((row) => [row.node.id, row.node.name.fr]));
      return [
        { key: 'name', label: 'Nom', value: (row) => row.name.fr },
        { key: 'code', label: 'Code', value: (row) => row.code },
        { key: 'category', label: 'Catégorie', value: (row) => names.get(row.categoryId) ?? '—' },
        { key: 'variants', label: 'Déclinaisons', numeric: true, value: (row) => row.variantCount },
      ];
    },
  );

  protected readonly draftOpen = signal(false);
  protected readonly charts = signal<readonly FolieShopSizeChartView[]>([]);
  protected readonly colours = signal<readonly FolieShopColourView[]>([]);
  protected readonly axesLoaded = signal(false);
  protected readonly chartOptions = computed(() =>
    this.charts().map((chart) => ({ value: chart.id, label: chart.name.fr })),
  );
  protected readonly colourOptions = computed(() =>
    this.colours().map((colour) => ({ value: colour.id, label: colour.name.fr })),
  );
  /** Le formulaire — publics pour que la spec joue le geste sans le DOM projeté. */
  readonly draftName = signal('');
  readonly draftCategory = signal<string | null>(null);
  readonly draftChart = signal<string | null>(null);
  readonly draftColours = signal<readonly string[]>([]);
  readonly draftFormats = signal('');
  protected readonly drafting = signal(false);
  protected readonly canDraft = computed(
    () => this.draftName().trim() !== '' && this.draftCategory() !== null && !this.drafting(),
  );

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    const [products, tree] = await Promise.allSettled([
      this.api.list(this.tab(), this.categoryFilter()),
      this.categoriesApi.tree('active'),
    ]);
    if (tree.status === 'fulfilled') {
      this.tree.set(tree.value);
    }
    this.treeFailed.set(tree.status === 'rejected');
    if (products.status === 'fulfilled') {
      this.products.set(products.value);
      this.state.set('ready');
    } else {
      this.state.set('error');
    }
  }

  async showTab(tab: FolieShopProductStatus): Promise<void> {
    this.tab.set(tab);
    await this.reloadProducts();
  }

  async filterCategory(categoryId: string | null): Promise<void> {
    this.categoryFilter.set(categoryId);
    await this.reloadProducts();
  }

  protected open(row: FolieShopProductSummaryView): void {
    void this.router.navigate(['/folie-shop/produits', row.id]);
  }

  /** Les grilles et les couleurs, à la première ouverture du formulaire seulement. */
  async openDraft(open: boolean): Promise<void> {
    this.draftOpen.set(open);
    if (!open || this.axesLoaded()) {
      return;
    }
    try {
      const [charts, colours] = await Promise.all([
        this.chartsApi.list('active'),
        this.coloursApi.list('active'),
      ]);
      this.charts.set(charts);
      this.colours.set(colours);
      this.axesLoaded.set(true);
    } catch (error) {
      this.notify.error(error, 'Les grilles et les couleurs n’ont pas pu être lues.');
    }
  }

  async draft(): Promise<void> {
    const categoryId = this.draftCategory();
    if (!this.canDraft() || categoryId === null) {
      return;
    }
    this.drafting.set(true);
    try {
      const created = await this.api.draft(
        this.draftPayload(categoryId),
        this.intents.keyFor(DRAFT_SUBJECT),
      );
      this.intents.done(DRAFT_SUBJECT);
      this.draftOpen.set(false);
      this.resetDraft();
      await this.router.navigate(['/folie-shop/produits', created.id]);
    } catch (error) {
      this.notify.refused(error, 'Le produit n’a pas pu être créé.');
    } finally {
      this.drafting.set(false);
    }
  }

  /** Sans grille, couleur ni format, pas d'`axes` : le produit naît avec sa déclinaison unique. */
  private draftPayload(categoryId: string): DraftFolieShopProductPayload {
    const name = { fr: this.draftName().trim() };
    const formats = formatLabelsOf(this.draftFormats()).map((fr) => ({ label: { fr } }));
    const sizeChartId = this.draftChart();
    const colourIds = this.draftColours();
    if (sizeChartId === null && colourIds.length === 0 && formats.length === 0) {
      return { name, categoryId };
    }
    return { name, categoryId, axes: { sizeChartId, colourIds, formats } };
  }

  private async reloadProducts(): Promise<void> {
    this.state.set('loading');
    try {
      this.products.set(await this.api.list(this.tab(), this.categoryFilter()));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private resetDraft(): void {
    this.draftName.set('');
    this.draftCategory.set(null);
    this.draftChart.set(null);
    this.draftColours.set([]);
    this.draftFormats.set('');
  }
}
