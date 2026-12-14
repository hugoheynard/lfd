import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieShopCollectionSummaryView,
  FolieShopListedStatus,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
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
import { WINDOW_STATE_LABELS, windowState } from '../data/collection-window';
import { CollectionsService } from '../data/collections.service';
import { statusTabs } from '../data/reference-status';

type LoadState = 'loading' | 'error' | 'ready';

/** Le sujet de l'intention de déclarer : un seul popover, un seul geste à la fois. */
const DECLARE_SUBJECT = 'declare-collection';

/**
 * **Les collections** de la Folie Shop (`plan-catalogue.md`, § 5.11) : la mise
 * en avant, en service ou archivées, et « Nouvelle collection » (un nom, une
 * adresse) qui mène à la collection une fois déclarée.
 *
 * À l'ouverture : **1 appel** (la liste de l'onglet). Changer d'onglet en
 * refait un. La colonne « Fenêtre » est lue à l'horloge du navigateur, à titre
 * indicatif : le serveur reste juge de ce qui se montre.
 */
@Component({
  selector: 'app-collections-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPopoverComponent,
    FoldPopoverTriggerDirective,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './collections-page.html',
  styleUrl: './collections-page.scss',
})
export class CollectionsPage {
  private readonly api = inject(CollectionsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly tabs = statusTabs('Archivées');
  protected readonly rowKey = (row: FolieShopCollectionSummaryView): string => row.id;

  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly state = signal<LoadState>('loading');
  protected readonly collections = signal<readonly FolieShopCollectionSummaryView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_catalogue:write'));
  /** L'instant de la dernière lecture : la fenêtre se dit par rapport à lui. */
  private readonly readAt = signal(Date.now());

  protected readonly columns = computed<readonly FoldTableColumn<FolieShopCollectionSummaryView>[]>(
    () => {
      const now = this.readAt();
      return [
        { key: 'name', label: 'Nom', value: (row) => row.name.fr },
        { key: 'slug', label: 'Adresse', value: (row) => row.slug },
        {
          key: 'window',
          label: 'Fenêtre',
          value: (row) =>
            row.status === 'archived'
              ? 'Archivée'
              : WINDOW_STATE_LABELS[windowState(row.schedule, now)],
        },
        { key: 'products', label: 'Produits', numeric: true, value: (row) => row.productCount },
      ];
    },
  );

  protected readonly declareOpen = signal(false);
  /** Le popover — publics pour que la spec joue le geste sans le DOM projeté. */
  readonly draftName = signal('');
  readonly draftSlug = signal('');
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
      this.collections.set(await this.api.list(this.tab()));
      this.readAt.set(Date.now());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async showTab(tab: FolieShopListedStatus): Promise<void> {
    this.tab.set(tab);
    await this.reload();
  }

  protected open(row: FolieShopCollectionSummaryView): void {
    void this.router.navigate(['/folie-shop/collections', row.id]);
  }

  async declare(): Promise<void> {
    if (!this.canDeclare()) {
      return;
    }
    this.declaring.set(true);
    try {
      const created = await this.api.declare(
        { name: { fr: this.draftName().trim() }, slug: this.draftSlug().trim() },
        this.intents.keyFor(DECLARE_SUBJECT),
      );
      this.intents.done(DECLARE_SUBJECT);
      this.declareOpen.set(false);
      this.draftName.set('');
      this.draftSlug.set('');
      await this.router.navigate(['/folie-shop/collections', created.id]);
    } catch (error) {
      this.notify.refused(error, 'La collection n’a pas pu être déclarée.');
    } finally {
      this.declaring.set(false);
    }
  }
}
