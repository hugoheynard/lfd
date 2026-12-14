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
import type { FolieShopCollectionView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CollectionsService } from '../data/collections.service';
import {
  draftOf,
  EMPTY_LOCALIZED_DRAFT,
  inputOf,
  isEmptyDraft,
  sameDraft,
  type LocalizedDraft,
} from '../data/localized-draft';
import { CollectionCoverCard } from '../collection-cover-card/collection-cover-card';
import { CollectionProductsCard } from '../collection-products-card/collection-products-card';
import { CollectionWindowCard } from '../collection-window-card/collection-window-card';
import { LocalizedTextFields } from '../localized-text-fields/localized-text-fields';
import { ReferenceLifecycle } from '../reference-lifecycle/reference-lifecycle';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Une collection** (`plan-catalogue.md`, § 5.7, § 5.11) : son nom, son
 * adresse et les anciennes, sa fenêtre d'affichage, sa couverture, ses textes
 * pour les moteurs de recherche, ses produits dans l'ordre choisi, et son
 * cycle de vie. Une collection archivée ne se modifie plus à l'écran : on la
 * restaure d'abord.
 *
 * À l'ouverture : **1 appel** — la collection, ses produits (nom et statut)
 * compris. La médiathèque n'est lue qu'au geste « Choisir une image », la
 * liste des produits qu'au premier geste « Ajouter un produit » (2 appels,
 * brouillons et en ligne). Chaque geste relit la collection seule.
 */
@Component({
  selector: 'app-collection-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CollectionCoverCard,
    CollectionProductsCard,
    CollectionWindowCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    LocalizedTextFields,
    ReferenceLifecycle,
  ],
  templateUrl: './collection-page.html',
  styleUrl: './collection-page.scss',
})
export class CollectionPage {
  private readonly api = inject(CollectionsService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly collection = signal<FolieShopCollectionView | null>(null);
  /** L'heure du navigateur à la dernière lecture : la fenêtre se dit par rapport à elle. */
  protected readonly readAt = signal(Date.now());
  /** Les saisies — publiques pour que la spec joue les gestes sans le DOM de fold. */
  readonly draftName = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly draftSlug = signal('');
  readonly draftSeoTitle = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly draftSeoDescription = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  protected readonly busy = signal(false);

  protected readonly archived = computed(() => this.collection()?.status === 'archived');
  protected readonly canManage = computed(() => this.permissions.can('folie_shop_catalogue:write'));
  protected readonly editable = computed(() => this.canManage() && !this.archived());
  protected readonly title = computed(() => this.collection()?.name.fr ?? 'Collection');

  protected readonly nameChanged = computed(() => {
    const collection = this.collection();
    return collection !== null && !sameDraft(draftOf(collection.name), this.draftName());
  });
  protected readonly slugChanged = computed(() => {
    const collection = this.collection();
    const slug = this.draftSlug().trim();
    return collection !== null && slug !== '' && slug !== collection.slug;
  });
  protected readonly seoChanged = computed(() => {
    const collection = this.collection();
    return (
      collection !== null &&
      (!sameDraft(draftOf(collection.seo.title), this.draftSeoTitle()) ||
        !sameDraft(draftOf(collection.seo.description), this.draftSeoDescription()))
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

  rename(): Promise<void> {
    return this.run('Nom enregistré.', 'Le nom n’a pas pu être enregistré.', () =>
      this.api.rename(this.id(), inputOf(this.draftName())),
    );
  }

  changeSlug(): Promise<void> {
    return this.run(
      'Adresse enregistrée ; l’ancienne redirige vers la nouvelle.',
      'L’adresse n’a pas pu être enregistrée.',
      () => this.api.changeSlug(this.id(), this.draftSlug().trim()),
    );
  }

  /** Un texte vidé dans les trois langues est effacé (`null`). */
  setSeo(): Promise<void> {
    const title = this.draftSeoTitle();
    const description = this.draftSeoDescription();
    return this.run(
      'Référencement enregistré.',
      'Le référencement n’a pas pu être enregistré.',
      () =>
        this.api.setSeo(this.id(), {
          title: isEmptyDraft(title) ? null : inputOf(title),
          description: isEmptyDraft(description) ? null : inputOf(description),
        }),
    );
  }

  archive(): Promise<void> {
    return this.run('Collection archivée.', 'La collection n’a pas pu être archivée.', () =>
      this.api.archive(this.id()),
    );
  }

  restore(): Promise<void> {
    return this.run('Collection restaurée.', 'La collection n’a pas pu être restaurée.', () =>
      this.api.restore(this.id()),
    );
  }

  async remove(): Promise<void> {
    try {
      await this.api.remove(this.id());
      this.notify.success('Collection supprimée.');
      await this.router.navigate(['/folie-shop/collections']);
    } catch (error) {
      this.notify.refused(error, 'La collection n’a pas pu être supprimée.');
    }
  }

  /** Une carte a joué son geste : la collection est relue. */
  async refresh(): Promise<void> {
    try {
      this.apply(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'La collection n’a pas pu être relue.');
    }
  }

  /** Un geste, puis la collection relue ; le refus de l'API est montré tel quel. */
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
      await this.refresh();
    } catch (error) {
      this.notify.refused(error, fallback);
    } finally {
      this.busy.set(false);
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

  private apply(collection: FolieShopCollectionView): void {
    this.collection.set(collection);
    this.readAt.set(Date.now());
    this.draftName.set(draftOf(collection.name));
    this.draftSlug.set(collection.slug);
    this.draftSeoTitle.set(draftOf(collection.seo.title));
    this.draftSeoDescription.set(draftOf(collection.seo.description));
  }
}
