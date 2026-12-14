import {
  type CdkDragDrop,
  CdkDrag,
  CdkDragHandle,
  CdkDragPlaceholder,
  CdkDropList,
} from '@angular/cdk/drag-drop';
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
  FolieShopCollectionProductView,
  FolieShopProductStatus,
  FolieShopProductSummaryView,
} from '@lfd/backoffice-contracts';
import {
  type FoldBadgeVariant,
  FoldBadgeComponent,
  FoldButtonIconComponent,
  FoldCardComponent,
  FoldComboboxComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import {
  ReorderHandle,
  type ReorderStep,
} from '../../production/workstations-page/reorder-handle/reorder-handle';
import { CollectionsService } from '../data/collections.service';
import { playProductGesture } from '../data/product-gesture';
import { ProductsService } from '../data/products.service';
import { reordered } from '../data/reordered';

/** Au doigt, un appui long saisit la ligne : un glissé court fait défiler la page. */
const DRAG_START_DELAY = { touch: 250, mouse: 0 } as const;

const STATUS_BADGES: Readonly<
  Record<FolieShopProductStatus, { readonly label: string; readonly variant: FoldBadgeVariant }>
> = {
  draft: { label: 'Brouillon', variant: 'neutral' },
  published: { label: 'En ligne', variant: 'success' },
  archived: { label: 'Archivé', variant: 'warning' },
};

/**
 * **Les produits d'une collection, dans l'ordre choisi** (`plan-catalogue.md`,
 * § 5.11). Ajouter cherche dans la liste des produits — brouillons et en
 * ligne, lus au premier geste seulement (**2 appels**, un par onglet : l'API
 * ne liste qu'un statut à la fois et ne cherche pas par nom) — et place le
 * produit en dernier. L'ordre se règle en glissant une ligne, ou au clavier
 * par la poignée (flèches haut et bas) ; chaque déplacement envoie la
 * permutation **entière**. Seuls les produits en ligne paraissent en boutique ;
 * un archivé garde sa place.
 */
@Component({
  selector: 'app-collection-products-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDragPlaceholder,
    CdkDropList,
    FoldBadgeComponent,
    FoldButtonIconComponent,
    FoldCardComponent,
    FoldComboboxComponent,
    FoldElementTitleComponent,
    ReorderHandle,
  ],
  templateUrl: './collection-products-card.html',
  styleUrl: './collection-products-card.scss',
})
export class CollectionProductsCard {
  private readonly api = inject(CollectionsService);
  private readonly productsApi = inject(ProductsService);
  private readonly notify = inject(NotifyService);

  readonly collectionId = input.required<string>();
  readonly products = input.required<readonly FolieShopCollectionProductView[]>();
  readonly editable = input(false);

  readonly changed = output();

  protected readonly badges = STATUS_BADGES;
  protected readonly dragDelay = DRAG_START_DELAY;
  protected readonly busy = signal(false);
  protected readonly announcement = signal('');
  /** `null` : pas encore lus. */
  private readonly candidates = signal<readonly FolieShopProductSummaryView[] | null>(null);
  protected readonly searching = signal(false);
  protected readonly options = computed(() => {
    const held = new Set(this.products().map((p) => p.productId));
    return (this.candidates() ?? [])
      .filter((p) => !held.has(p.id))
      .map((p) => ({ value: p.id, label: `${p.name.fr} — ${p.code}` }));
  });

  /** Les produits qu'on peut ajouter, lus une fois, au premier geste. */
  async loadCandidates(): Promise<void> {
    if (this.candidates() !== null || this.searching()) {
      return;
    }
    this.searching.set(true);
    try {
      const [drafts, published] = await Promise.all([
        this.productsApi.list('draft', null),
        this.productsApi.list('published', null),
      ]);
      this.candidates.set([...published, ...drafts]);
    } catch (error) {
      this.notify.error(error, 'La liste des produits n’a pas pu être lue.');
    } finally {
      this.searching.set(false);
    }
  }

  add(productId: string): Promise<void> {
    return this.play('Produit ajouté en dernier.', 'Le produit n’a pas pu être ajouté.', () =>
      this.api.addProduct(this.collectionId(), productId),
    );
  }

  remove(productId: string): Promise<void> {
    return this.play('Produit retiré.', 'Le produit n’a pas pu être retiré.', () =>
      this.api.removeProduct(this.collectionId(), productId),
    );
  }

  move(index: number, step: ReorderStep): Promise<void> {
    return this.moveTo(index, index + step);
  }

  protected dropped(event: CdkDragDrop<unknown>): Promise<void> {
    return this.moveTo(event.previousIndex, event.currentIndex);
  }

  protected productName(product: FolieShopCollectionProductView): string {
    return `« ${product.name.fr} »`;
  }

  private async moveTo(from: number, to: number): Promise<void> {
    const ids = reordered(
      this.products().map((p) => p.productId),
      from,
      to,
    );
    if (ids === null || this.busy()) {
      return;
    }
    this.announcement.set(`Produit déplacé en place ${String(to + 1)} sur ${String(ids.length)}.`);
    await this.play('Ordre enregistré.', 'L’ordre n’a pas pu être enregistré.', () =>
      this.api.reorder(this.collectionId(), ids),
    );
  }

  private play(success: string, fallback: string, gesture: () => Promise<void>): Promise<void> {
    return playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success,
      fallback,
      gesture,
      done: () => this.changed.emit(),
    });
  }
}
