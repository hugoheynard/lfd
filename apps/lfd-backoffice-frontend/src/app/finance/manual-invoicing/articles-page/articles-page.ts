import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { AccountingActivityView, ManualInvoiceArticleView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ratePercent, unitPrice } from '../../../comptabilite/invoice-dossier-format';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { ArticlePanel, type ArticlePanelData } from '../article-panel/article-panel';
import { unitLabel } from '../manual-invoice-format';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

const BASE_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'code', label: 'Code' },
  { key: 'label', label: 'Intitulé' },
  { key: 'unit', label: 'Unité' },
  { key: 'price', label: 'PU HT', numeric: true },
  { key: 'rate', label: 'TVA', numeric: true },
  { key: 'activity', label: 'Activité' },
];

/**
 * **Comptabilité › Articles** de la facture libre (`plan-facture-libre.md`,
 * § 2.8) : ce qu'une ligne peut pré-remplir. Un article s'archive, il ne se
 * supprime pas ; archivé, il n'est plus proposé à la saisie et se restaure.
 *
 * L'écran lit aussi les activités (`company_finance:read`), d'où sa garde
 * double ; créer, modifier, archiver et restaurer demandent
 * `manual_invoices:write`.
 */
@Component({
  selector: 'app-articles-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './articles-page.html',
  styleUrl: './articles-page.scss',
})
export class ArticlesPage {
  private readonly api = inject(ManualInvoicingReferencesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly canWrite = computed(() => this.permissions.can('manual_invoices:write'));

  protected readonly rows = signal<readonly ManualInvoiceArticleView[]>([]);
  private readonly activities = signal<readonly AccountingActivityView[]>([]);
  protected readonly withArchived = signal(false);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  /** L'article dont l'archivage ou la restauration est en vol. */
  protected readonly pending = signal<string | null>(null);

  protected readonly columns = computed<readonly FoldTableColumn[]>(() =>
    this.canWrite() ? [...BASE_COLUMNS, { key: 'actions', label: '' }] : BASE_COLUMNS,
  );
  protected readonly rowKey = (row: ManualInvoiceArticleView): string => row.id;
  protected readonly unitPrice = unitPrice;
  protected readonly rate = ratePercent;
  protected readonly unitLabel = unitLabel;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [articles, activities] = await Promise.all([
        this.api.articles(this.withArchived()),
        this.api.activities(),
      ]);
      this.rows.set(articles.articles);
      this.activities.set(activities.activities);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les articles sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggleArchived(shown: boolean): void {
    this.withArchived.set(shown);
    void this.reload();
  }

  protected activityOf(row: ManualInvoiceArticleView): string {
    return (
      this.activities().find((activity) => activity.id === row.activityId)?.name ?? row.activityId
    );
  }

  protected async open(article: ManualInvoiceArticleView | null): Promise<void> {
    const data: ArticlePanelData = { article, activities: this.activities() };
    const done = await this.panels.open<ArticlePanelData, boolean>(ArticlePanel, {
      data,
      width: 'md',
    }).closed;
    if (done === true) {
      await this.reload();
    }
  }

  protected async archive(row: ManualInvoiceArticleView): Promise<void> {
    await this.gesture(row, 'archive', () =>
      this.api.archiveArticle(row.id, this.intents.keyFor(`archive:${row.id}`)),
    );
  }

  protected async restore(row: ManualInvoiceArticleView): Promise<void> {
    await this.gesture(row, 'restore', () =>
      this.api.restoreArticle(row.id, this.intents.keyFor(`restore:${row.id}`)),
    );
  }

  private async gesture(
    row: ManualInvoiceArticleView,
    kind: 'archive' | 'restore',
    send: () => Promise<void>,
  ): Promise<void> {
    this.pending.set(row.id);
    this.actionError.set(null);
    try {
      await send();
      this.intents.done(`${kind}:${row.id}`);
      this.notify.success(
        kind === 'archive' ? `Article ${row.code} archivé.` : `Article ${row.code} restauré.`,
      );
      await this.reload();
    } catch (caught) {
      this.actionError.set(
        httpErrorMessage(
          caught,
          kind === 'archive'
            ? "L'article n'a pas pu être archivé."
            : "L'article n'a pas pu être restauré.",
        ),
      );
    } finally {
      this.pending.set(null);
    }
  }

  /** Relecture après un geste : la liste garde ce qu'elle avait si elle échoue. */
  private async reload(): Promise<void> {
    try {
      this.rows.set((await this.api.articles(this.withArchived())).articles);
    } catch (caught) {
      this.actionError.set(httpErrorMessage(caught, 'La liste n’a pas pu être relue.'));
    }
  }
}
