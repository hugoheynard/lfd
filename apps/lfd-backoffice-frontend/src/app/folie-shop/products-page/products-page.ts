import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  DraftFolieShopProductPayload,
  FolieShopProductStatus,
  FolieShopProductSummaryView,
  FolieShopVocabulariesView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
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
import { parentOptions } from '../data/category-tree';
import { ListingService } from '../data/listing.service';
import { formatLabelsOf, PRODUCT_STATUS_TABS } from '../data/product-status';
import { ProductsService } from '../data/products.service';
import { VocabulariesService } from '../data/vocabularies.service';

type LoadState = 'loading' | 'error' | 'ready';

/** Le sujet de l'intention de créer : un seul popover, un seul geste à la fois. */
const DRAFT_SUBJECT = 'draft-product';

/**
 * **Les produits** de la Folie Shop (`plan-catalogue.md`, § 5.4, § 8.0) : un
 * onglet par statut, filtrés par catégorie. « Nouveau produit » crée un
 * brouillon avec ses axes (grille, couleurs, formats) — sans axe, il naît avec
 * sa déclinaison unique — et mène à sa fiche.
 *
 * À l'ouverture : **2 appels** (`plan-catalogue.md`, § 8.0) — les produits de
 * l'onglet, qui portent le nom de leur catégorie, et les vocabulaires (l'arbre
 * du filtre, les grilles et les couleurs du formulaire de création). Changer
 * d'onglet ou de catégorie relit les produits seuls ; « Réessayer » relit les
 * deux. « Reconstruire la vitrine » (droit d'écriture) récrit la projection
 * des filtres de la boutique, après confirmation.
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
    FoldInlineConfirmComponent,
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
  private readonly vocabulariesApi = inject(VocabulariesService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  private readonly listing = inject(ListingService);

  protected readonly tabs = PRODUCT_STATUS_TABS;
  protected readonly rowKey = (row: FolieShopProductSummaryView): string => row.id;

  readonly tab = signal<FolieShopProductStatus>('draft');
  readonly categoryFilter = signal<string | null>(null);
  protected readonly state = signal<LoadState>('loading');
  protected readonly products = signal<readonly FolieShopProductSummaryView[]>([]);
  protected readonly vocabularies = signal<FolieShopVocabulariesView | null>(null);
  /** Les vocabulaires n'ont pas pu être lus : la liste reste, le filtre et la création se taisent. */
  protected readonly vocabulariesFailed = signal(false);
  protected readonly categories = computed(() =>
    parentOptions(this.vocabularies()?.categories ?? []),
  );
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_catalogue:write'));

  protected readonly columns = computed<readonly FoldTableColumn<FolieShopProductSummaryView>[]>(
    () => [
      { key: 'name', label: 'Nom', value: (row) => row.name.fr },
      { key: 'code', label: 'Code', value: (row) => row.code },
      { key: 'category', label: 'Catégorie', value: (row) => row.categoryName.fr },
      { key: 'variants', label: 'Déclinaisons', numeric: true, value: (row) => row.variantCount },
    ],
  );

  protected readonly draftOpen = signal(false);
  protected readonly chartOptions = computed(() =>
    (this.vocabularies()?.sizeCharts ?? []).map((chart) => ({
      value: chart.id,
      label: chart.name.fr,
    })),
  );
  protected readonly colourOptions = computed(() =>
    (this.vocabularies()?.colours ?? []).map((colour) => ({
      value: colour.id,
      label: colour.name.fr,
    })),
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

  /** La confirmation de la reconstruction, tenue ouverte jusqu'à la réponse. */
  readonly rebuildOpen = signal(false);
  protected readonly rebuilding = signal(false);

  constructor() {
    void this.reload();
  }

  /**
   * Reconstruit la vitrine filtrée (`plan-catalogue.md`, § 6.3). L'API répond
   * 204 sans compte ni message : le succès se dit ici, un refus avec les mots
   * de l'API.
   */
  async rebuild(): Promise<void> {
    if (this.rebuilding()) {
      return;
    }
    this.rebuilding.set(true);
    try {
      await this.listing.rebuild();
      this.notify.success('Vitrine reconstruite à partir des produits en ligne.');
    } catch (error) {
      this.notify.refused(error, 'La vitrine n’a pas pu être reconstruite.');
    } finally {
      this.rebuilding.set(false);
      this.rebuildOpen.set(false);
    }
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    const [products, vocabularies] = await Promise.allSettled([
      this.api.list(this.tab(), this.categoryFilter()),
      this.vocabulariesApi.read(),
    ]);
    if (vocabularies.status === 'fulfilled') {
      this.vocabularies.set(vocabularies.value);
    }
    this.vocabulariesFailed.set(vocabularies.status === 'rejected');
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

  openDraft(open: boolean): void {
    this.draftOpen.set(open);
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
