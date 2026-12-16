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
import { RouterLink } from '@angular/router';
import type { FolieShopKitComponentView, FolieShopKitRecipeView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { factWhen } from '../../../../shared/journal/units';
import { PageGestures } from '../../../purchasing/data/gestures';
import { articleName } from '../../data/article-name';
import { KIT_MODE_EXPLANATIONS, KIT_MODE_LABELS, kitName } from '../data/kit-words';
import { KitsService } from '../data/kits.service';

/**
 * **La recette d'un kit** (`documentation/folie-shop/plan-stock.md`, § 7.5) :
 * son contenu, sa façon, et son archivage, qui ne se défait pas. Archivée, elle
 * désassemble encore. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-kit-recipe-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './kit-recipe-page.html',
  styleUrl: './kit-recipe-page.scss',
})
export class KitRecipePage {
  private readonly api = inject(KitsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly gestures = new PageGestures();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly recipe = signal<FolieShopKitRecipeView | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly title = computed(() => {
    const recipe = this.recipe();
    return recipe === null ? 'Recette d’un kit' : kitName(recipe);
  });
  protected readonly words = computed(() => {
    const recipe = this.recipe();
    return recipe === null
      ? null
      : {
          mode: KIT_MODE_LABELS[recipe.mode],
          explanation: KIT_MODE_EXPLANATIONS[recipe.mode],
          declared: `${recipe.kitSku}. Recette déclarée le ${factWhen(recipe.declaredAt)}.`,
          archived: recipe.archivedAt === null ? null : factWhen(recipe.archivedAt),
        };
  });
  protected readonly columns: readonly FoldTableColumn<FolieShopKitComponentView>[] = [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'quantity', label: 'Pièces par kit', numeric: true, value: (row) => row.quantity },
  ];
  protected readonly rowKey = (row: FolieShopKitComponentView): string => row.sku;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  async archive(): Promise<void> {
    const done = await this.gestures.run(
      'Recette archivée.',
      'La recette n’a pas pu être archivée.',
      () => this.api.archive(this.id()),
    );
    if (done) {
      await this.reload();
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.recipe.set(await this.api.recipe(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
