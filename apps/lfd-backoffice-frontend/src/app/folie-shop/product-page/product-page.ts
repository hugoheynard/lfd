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
  ChangeFolieShopVariantPricesPayload,
  DeclareFolieShopProductAxesPayload,
  FolieShopLocalizedInput,
  FolieShopProductView,
  FolieShopVocabulariesView,
  GenerateFolieShopVariantsPayload,
  SetFolieShopProductionReferencePayload,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { parentOptions } from '../data/category-tree';
import { ProductsService } from '../data/products.service';
import { axisNames, variantLabel } from '../data/variant-grid';
import { VocabulariesService } from '../data/vocabularies.service';
import { ProductAddressCard } from '../product-address-card/product-address-card';
import { ProductAxesCard } from '../product-axes-card/product-axes-card';
import { ProductFitCard } from '../product-fit-card/product-fit-card';
import { ProductGalleryCard } from '../product-gallery-card/product-gallery-card';
import { ProductGarmentCard } from '../product-garment-card/product-garment-card';
import { ProductIdentityCard } from '../product-identity-card/product-identity-card';
import { ProductPreview, type ProductPreviewData } from '../product-preview/product-preview';
import { ProductPublicationCard } from '../product-publication-card/product-publication-card';
import { ProductVariantsCard } from '../product-variants-card/product-variants-card';
import { ReferenceLifecycle } from '../reference-lifecycle/reference-lifecycle';
import { VariantDetailsCard } from '../variant-details-card/variant-details-card';
import { VariantGridCard } from '../variant-grid-card/variant-grid-card';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **La fiche d'un produit** (`plan-catalogue.md`, § 5.4 à § 5.9, § 8.0) :
 * publication et manques ; identité, catégorie et référence de modèle ; axes ;
 * la grille en un geste ; les déclinaisons, leur prix en lot et leur prix le
 * plus bas des 30 jours ; la déclinaison ouverte ; fiche textile, coupe et
 * mannequin ; galeries générale et par couleur ; adresse et référencement ;
 * archiver, restaurer, supprimer. Un produit archivé ne se modifie plus : on
 * le restaure, il revient en brouillon. « Aperçu » montre le produit tel que
 * la boutique le présentera, sans rien relire. Les cartes de C9c jouent leurs gestes
 * elles-mêmes et émettent `changed`, comme la déclinaison ouverte.
 *
 * À l'ouverture : **2 appels** — le produit (déclinaisons, nom de catégorie,
 * manques de publication et prix de référence compris) et les vocabulaires
 * (grilles, couleurs, arbre des catégories, listes de la fiche textile). La
 * médiathèque n'est lue qu'au geste « Ajouter une image ». Chaque geste relit
 * le produit seul ; « Réessayer » relit les deux.
 */
@Component({
  selector: 'app-product-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ProductAddressCard,
    ProductAxesCard,
    ProductFitCard,
    ProductGalleryCard,
    ProductGarmentCard,
    ProductIdentityCard,
    ProductPublicationCard,
    ProductVariantsCard,
    ReferenceLifecycle,
    VariantDetailsCard,
    VariantGridCard,
  ],
  templateUrl: './product-page.html',
  styleUrl: './product-page.scss',
})
export class ProductPage {
  private readonly api = inject(ProductsService);
  private readonly vocabulariesApi = inject(VocabulariesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly panels = inject(FoldPanelHostService);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly product = signal<FolieShopProductView | null>(null);
  protected readonly vocabularies = signal<FolieShopVocabulariesView | null>(null);
  protected readonly charts = computed(() => this.vocabularies()?.sizeCharts ?? []);
  protected readonly colours = computed(() => this.vocabularies()?.colours ?? []);
  protected readonly categories = computed(() =>
    parentOptions(this.vocabularies()?.categories ?? []),
  );
  /** Les galeries des couleurs du produit, dans l'ordre de ses axes. */
  protected readonly colourGalleries = computed(() => {
    const product = this.product();
    const names = this.names();
    if (product === null || names === null) {
      return [];
    }
    return product.axes.colourIds.map((colourId) => ({
      colourId,
      name: names.colours.get(colourId) ?? 'couleur archivée',
      images: product.media.colours.find((c) => c.colourId === colourId)?.images ?? [],
    }));
  });
  /** La déclinaison ouverte — publique pour que la spec la choisisse. */
  readonly openVariantId = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly canManage = computed(() => this.permissions.can('folie_shop_catalogue:write'));
  protected readonly editable = computed(
    () => this.canManage() && this.product()?.status !== 'archived',
  );
  protected readonly title = computed(() => this.product()?.name.fr ?? 'Produit');
  protected readonly chart = computed(
    () => this.charts().find((chart) => chart.id === this.product()?.axes.sizeChartId) ?? null,
  );
  protected readonly names = computed(() => {
    const product = this.product();
    return product === null ? null : axisNames(product, this.chart(), this.colours());
  });
  protected readonly openVariant = computed(
    () => this.product()?.variants.find((v) => v.id === this.openVariantId()) ?? null,
  );
  protected readonly openVariantLabel = computed(() => {
    const variant = this.openVariant();
    const names = this.names();
    return variant === null || names === null ? '' : variantLabel(variant, names);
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

  /** L'aperçu de la boutique, tiré de ce que la fiche a déjà lu : aucun appel. */
  openPreview(): void {
    const product = this.product();
    const vocabularies = this.vocabularies();
    if (product === null || vocabularies === null) {
      return;
    }
    this.panels.open<ProductPreviewData, void>(ProductPreview, {
      data: { product, vocabularies },
    });
  }

  rename(name: FolieShopLocalizedInput): Promise<void> {
    return this.run('Nom enregistré.', 'Le nom n’a pas pu être enregistré.', () =>
      this.api.rename(this.id(), name),
    );
  }

  move(categoryId: string): Promise<void> {
    return this.run('Produit déplacé.', 'Le produit n’a pas pu être déplacé.', () =>
      this.api.move(this.id(), categoryId),
    );
  }

  setProductionReference(
    reference: SetFolieShopProductionReferencePayload['productionReference'],
  ): Promise<void> {
    return this.run('Référence enregistrée.', 'La référence n’a pas pu être enregistrée.', () =>
      this.api.setProductionReference(this.id(), reference),
    );
  }

  declareAxes(payload: DeclareFolieShopProductAxesPayload): Promise<void> {
    return this.run('Axes enregistrés.', 'Les axes n’ont pas pu être enregistrés.', () =>
      this.api.declareAxes(this.id(), payload),
    );
  }

  async generate(payload: GenerateFolieShopVariantsPayload): Promise<void> {
    await this.run('', 'La grille n’a pas pu être générée.', async () => {
      const { ids } = await this.api.generate(this.id(), payload);
      this.notify.success(
        ids.length === 0
          ? 'Toutes ces combinaisons existaient déjà.'
          : `${ids.length} déclinaison(s) créée(s).`,
      );
    });
  }

  changePrices(payload: ChangeFolieShopVariantPricesPayload): Promise<void> {
    return this.run('Prix enregistré.', 'Le prix n’a pas pu être enregistré.', () =>
      this.api.changePrices(this.id(), payload),
    );
  }

  /** Une carte a joué son geste elle-même : on relit le produit. */
  async productChanged(): Promise<void> {
    await this.refresh();
  }

  /** La déclinaison ouverte a changé (elle joue ses gestes elle-même) : on relit le produit. */
  async variantChanged(): Promise<void> {
    await this.refresh();
    if (this.openVariant() === null) {
      this.openVariantId.set(null);
    }
  }

  archive(): Promise<void> {
    return this.run('Produit archivé.', 'Le produit n’a pas pu être archivé.', () =>
      this.api.archive(this.id()),
    );
  }

  restore(): Promise<void> {
    return this.run('Produit restauré en brouillon.', 'Le produit n’a pas pu être restauré.', () =>
      this.api.restore(this.id()),
    );
  }

  async remove(): Promise<void> {
    try {
      await this.api.remove(this.id());
      this.notify.success('Produit supprimé.');
      await this.router.navigate(['/folie-shop/produits']);
    } catch (error) {
      this.notify.refused(error, 'Le produit n’a pas pu être supprimé.');
    }
  }

  /** Un geste, puis le produit relu ; le refus de l'API est montré tel quel. */
  private async run(
    success: string,
    fallback: string,
    gesture: () => Promise<void>,
  ): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await gesture();
      if (success !== '') {
        this.notify.success(success);
      }
    } catch (error) {
      this.notify.refused(error, fallback);
    } finally {
      await this.refresh();
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.product.set(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'Le produit n’a pas pu être relu.');
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      const [product, vocabularies] = await Promise.all([
        this.api.one(id),
        this.vocabulariesApi.read(),
      ]);
      this.product.set(product);
      this.vocabularies.set(vocabularies);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
