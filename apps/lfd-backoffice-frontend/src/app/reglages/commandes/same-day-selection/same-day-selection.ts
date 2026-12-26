import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import type { CommerceOperationView, SameDayPublicSelection } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CatalogueService } from '../../../b2b/catalogue/catalogue.service';
import type { CatalogProduct } from '../../../contenu/storefront-catalog';
import { StorefrontProductPicker } from '../../../contenu/storefront-product-picker/storefront-product-picker';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import { publicOperationsOf } from '../public-operation-words';

/** `forbidden` : pas le droit de lire la source — ce n'est pas une liste vide. */
type SourceState = 'loading' | 'error' | 'forbidden' | 'ready';

/** Une ligne choisie ; `name` à `null` : la source n'est pas lue, ou ne la connaît pas. */
interface ChosenRow {
  readonly key: string;
  readonly name: string | null;
}

/**
 * **La sélection du jour même des particuliers** : des opérations, des articles
 * désignés un par un, ou les deux
 * (`documentation/limites-de-commande/jour-meme-sur-stock.md`).
 *
 * Le composant propose et rend la sélection entière ; la carte qui le porte
 * enregistre et montre un refus. Chaque source a son droit de lecture : sans
 * lui, ce qui est choisi se lit par sa clé et se retire encore.
 */
@Component({
  selector: 'app-same-day-selection',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    StorefrontProductPicker,
  ],
  templateUrl: './same-day-selection.html',
  styleUrl: './same-day-selection.scss',
})
export class SameDaySelection implements OnInit {
  private readonly operationsApi = inject(CommerceOperationsService);
  private readonly catalogueApi = inject(CatalogueService);
  private readonly permissions = inject(PermissionsStore);

  readonly selection = input.required<SameDayPublicSelection>();
  readonly editable = input.required<boolean>();
  readonly changed = output<SameDayPublicSelection>();

  protected readonly operationsState = signal<SourceState>('loading');
  protected readonly productsState = signal<SourceState>('loading');
  private readonly operations = signal<readonly CommerceOperationView[]>([]);
  protected readonly products = signal<readonly CatalogProduct[]>([]);

  protected readonly chosenOperations = computed<readonly ChosenRow[]>(() => {
    const names = new Map(this.operations().map(({ key, name }) => [key, name.fr]));
    return this.selection().operationKeys.map((key) => ({ key, name: names.get(key) ?? null }));
  });

  protected readonly chosenProducts = computed<readonly ChosenRow[]>(() => {
    const names = new Map(this.products().map(({ sku, name }) => [sku, name]));
    return this.selection().skus.map((sku) => ({ key: sku, name: names.get(sku) ?? null }));
  });

  /** Les opérations des particuliers qui restent à ajouter. */
  protected readonly operationOptions = computed(() => {
    const chosen = this.selection().operationKeys;
    return publicOperationsOf(this.operations())
      .filter(({ key }) => !chosen.includes(key))
      .map(({ key, name }) => ({ value: key, label: name.fr }));
  });

  protected readonly empty = computed(
    () => this.selection().operationKeys.length === 0 && this.selection().skus.length === 0,
  );

  ngOnInit(): void {
    void this.loadOperations();
    void this.loadProducts();
  }

  protected async loadOperations(): Promise<void> {
    if (!this.permissions.can('lfc_operations:read')) {
      this.operationsState.set('forbidden');
      return;
    }
    this.operationsState.set('loading');
    try {
      this.operations.set(await this.operationsApi.list());
      this.operationsState.set('ready');
    } catch {
      this.operationsState.set('error');
    }
  }

  protected async loadProducts(): Promise<void> {
    if (!this.permissions.can('lfc_catalog:read')) {
      this.productsState.set('forbidden');
      return;
    }
    this.productsState.set('loading');
    try {
      const items = await this.catalogueApi.list();
      this.products.set(
        items.map(({ sku, name, categoryId }) => ({ sku, name, shelf: categoryId })),
      );
      this.productsState.set('ready');
    } catch {
      this.productsState.set('error');
    }
  }

  protected addOperation(key: string): void {
    this.emit({ operationKeys: withKey(this.selection().operationKeys, key) });
  }

  protected removeOperation(key: string): void {
    this.emit({ operationKeys: withoutKey(this.selection().operationKeys, key) });
  }

  protected addProduct(sku: string): void {
    this.emit({ skus: withKey(this.selection().skus, sku) });
  }

  protected removeProduct(sku: string): void {
    this.emit({ skus: withoutKey(this.selection().skus, sku) });
  }

  private emit(change: Partial<SameDayPublicSelection>): void {
    this.changed.emit({ ...this.selection(), ...change });
  }
}

function withKey(keys: readonly string[], key: string): readonly string[] {
  return keys.includes(key) ? keys : [...keys, key];
}

function withoutKey(keys: readonly string[], key: string): readonly string[] {
  return keys.filter((other) => other !== key);
}
