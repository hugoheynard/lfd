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
  FolieShopCategoryNode,
  FolieShopCategoryTemplate,
  FolieShopCategoryView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CategoriesService } from '../data/categories.service';
import { parentOptions, subtreeIds } from '../data/category-tree';
import {
  draftOf,
  EMPTY_LOCALIZED_DRAFT,
  inputOf,
  isEmptyDraft,
  sameDraft,
  type LocalizedDraft,
} from '../data/localized-draft';
import { CategoryTemplateCard } from '../category-template-card/category-template-card';
import { LocalizedTextFields } from '../localized-text-fields/localized-text-fields';
import { ReferenceLifecycle } from '../reference-lifecycle/reference-lifecycle';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Une catégorie** (`plan-catalogue.md`, § 5.3, § 5.7, § 5.9) : son nom, sa
 * place dans l'arbre (parent et rang), son gabarit et son colis par défaut,
 * son adresse et ses textes pour les moteurs de recherche, et son cycle de
 * vie. Une catégorie archivée ne se modifie plus à l'écran : on la restaure
 * d'abord (refusé par le domaine si son parent est archivé).
 *
 * À l'ouverture : **2 appels** — la catégorie, et l'arbre en service pour
 * proposer un parent. Chaque geste relit les deux.
 */
@Component({
  selector: 'app-category-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CategoryTemplateCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    LocalizedTextFields,
    ReferenceLifecycle,
  ],
  templateUrl: './category-page.html',
  styleUrl: './category-page.scss',
})
export class CategoryPage {
  private readonly api = inject(CategoriesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly category = signal<FolieShopCategoryView | null>(null);
  protected readonly tree = signal<readonly FolieShopCategoryNode[]>([]);
  /** Les saisies — publiques pour que la spec joue les gestes sans le DOM de fold. */
  readonly draftName = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly draftParent = signal<string | null>(null);
  readonly draftRank = signal<number | null>(0);
  readonly draftSlug = signal('');
  readonly draftSeoTitle = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly draftSeoDescription = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  protected readonly busy = signal(false);

  protected readonly archived = computed(() => this.category()?.status === 'archived');
  protected readonly canManage = computed(() => this.permissions.can('folie_shop_catalogue:write'));
  protected readonly editable = computed(() => this.canManage() && !this.archived());
  protected readonly title = computed(() => this.category()?.name.fr ?? 'Catégorie');
  /** Les parents possibles : ni elle-même, ni une descendante (le domaine refuse le cycle). */
  protected readonly parents = computed(() =>
    parentOptions(this.tree(), subtreeIds(this.tree(), this.id())),
  );

  protected readonly nameChanged = computed(() => {
    const category = this.category();
    return category !== null && !sameDraft(draftOf(category.name), this.draftName());
  });
  protected readonly placeChanged = computed(() => {
    const category = this.category();
    return (
      category !== null &&
      this.draftRank() !== null &&
      (category.parentId !== this.draftParent() || category.rank !== this.draftRank())
    );
  });
  protected readonly slugChanged = computed(() => {
    const category = this.category();
    const slug = this.draftSlug().trim();
    return category !== null && slug !== '' && slug !== category.slug;
  });
  protected readonly seoChanged = computed(() => {
    const category = this.category();
    return (
      category !== null &&
      (!sameDraft(draftOf(category.seo.title), this.draftSeoTitle()) ||
        !sameDraft(draftOf(category.seo.description), this.draftSeoDescription()))
    );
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

  async rename(): Promise<void> {
    await this.run('Nom enregistré.', 'Le nom n’a pas pu être enregistré.', () =>
      this.api.rename(this.id(), inputOf(this.draftName())),
    );
  }

  /** Le parent puis le rang, chacun seulement s'il a changé. */
  async place(): Promise<void> {
    const category = this.category();
    const rank = this.draftRank();
    if (category === null || rank === null) {
      return;
    }
    const parentId = this.draftParent();
    await this.run('Place enregistrée.', 'La catégorie n’a pas pu être déplacée.', async () => {
      if (parentId !== category.parentId) {
        await this.api.move(this.id(), parentId);
      }
      if (rank !== category.rank) {
        await this.api.setRank(this.id(), rank);
      }
    });
  }

  async changeTemplate(template: FolieShopCategoryTemplate): Promise<void> {
    await this.run('Gabarit enregistré.', 'Le gabarit n’a pas pu être enregistré.', () =>
      this.api.changeTemplate(this.id(), template),
    );
  }

  async changeSlug(): Promise<void> {
    await this.run(
      'Adresse enregistrée ; l’ancienne redirige vers la nouvelle.',
      'L’adresse n’a pas pu être enregistrée.',
      () => this.api.changeSlug(this.id(), this.draftSlug().trim()),
    );
  }

  /** Un texte vidé dans les trois langues est effacé (`null`). */
  async setSeo(): Promise<void> {
    const title = this.draftSeoTitle();
    const description = this.draftSeoDescription();
    await this.run(
      'Référencement enregistré.',
      'Le référencement n’a pas pu être enregistré.',
      () =>
        this.api.setSeo(this.id(), {
          title: isEmptyDraft(title) ? null : inputOf(title),
          description: isEmptyDraft(description) ? null : inputOf(description),
        }),
    );
  }

  async archive(): Promise<void> {
    await this.run('Catégorie archivée.', 'La catégorie n’a pas pu être archivée.', () =>
      this.api.archive(this.id()),
    );
  }

  async restore(): Promise<void> {
    await this.run('Catégorie restaurée.', 'La catégorie n’a pas pu être restaurée.', () =>
      this.api.restore(this.id()),
    );
  }

  async remove(): Promise<void> {
    try {
      await this.api.remove(this.id());
      this.notify.success('Catégorie supprimée.');
      await this.router.navigate(['/folie-shop/categories']);
    } catch (error) {
      this.notify.refused(error, 'La catégorie n’a pas pu être supprimée.');
    }
  }

  /** Un geste, puis la catégorie et l'arbre relus ; le refus de l'API est montré tel quel. */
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
      this.notify.success(success);
    } catch (error) {
      this.notify.refused(error, fallback);
    } finally {
      // Relu même après un refus : un geste en deux temps (déplacer, puis
      // ranger) peut avoir abouti à moitié.
      await this.refresh();
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    try {
      const [category, tree] = await Promise.all([
        this.api.one(this.id()),
        this.api.tree('active'),
      ]);
      this.apply(category, tree);
    } catch (error) {
      this.notify.error(error, 'La catégorie n’a pas pu être relue.');
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      const [category, tree] = await Promise.all([this.api.one(id), this.api.tree('active')]);
      this.apply(category, tree);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private apply(category: FolieShopCategoryView, tree: readonly FolieShopCategoryNode[]): void {
    this.category.set(category);
    this.tree.set(tree);
    this.draftName.set(draftOf(category.name));
    this.draftParent.set(category.parentId);
    this.draftRank.set(category.rank);
    this.draftSlug.set(category.slug);
    this.draftSeoTitle.set(draftOf(category.seo.title));
    this.draftSeoDescription.set(draftOf(category.seo.description));
  }
}
