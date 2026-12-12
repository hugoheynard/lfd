import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { AccountingActivityView, ActivityAccountView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { day, ratePercent } from '../../../comptabilite/invoice-dossier-format';
import {
  ActivityAccountPanel,
  type ActivityAccountPanelData,
} from '../activity-account-panel/activity-account-panel';
import { ActivityPanel } from '../activity-panel/activity-panel';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'rate', label: 'Taux', numeric: true },
  { key: 'account', label: 'Compte de produit' },
  { key: 'from', label: 'En vigueur à partir du' },
];

/**
 * **Comptabilité › Activités** (`plan-facture-libre.md`, § 2.8) : un
 * découpage comptable de l'application, ses comptes de produit par taux, et
 * leurs versions datées. Une facture libre porte une activité ; l'export VE3
 * prend la version en vigueur au jour d'émission de la pièce.
 *
 * Ouvrir une activité et ajouter une version demandent
 * `company_finance:write` ; une version ne se modifie ni ne s'antidate.
 */
@Component({
  selector: 'app-activities-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './activities-page.html',
  styleUrl: './activities-page.scss',
})
export class ActivitiesPage {
  private readonly api = inject(ManualInvoicingReferencesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canWrite = computed(() => this.permissions.can('company_finance:write'));

  protected readonly activities = signal<readonly AccountingActivityView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ActivityAccountView): string =>
    `${String(row.ratePercent)}|${row.effectiveFrom}`;
  protected readonly rate = ratePercent;
  protected readonly day = day;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.activities.set((await this.api.activities()).activities);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les activités sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected async openActivity(): Promise<void> {
    const done = await this.panels.open<boolean>(ActivityPanel, { width: 'md' }).closed;
    if (done === true) {
      await this.load();
    }
  }

  protected async addAccount(activity: AccountingActivityView): Promise<void> {
    const data: ActivityAccountPanelData = {
      activityId: activity.id,
      activityName: activity.name,
    };
    const done = await this.panels.open<ActivityAccountPanelData, boolean>(ActivityAccountPanel, {
      data,
      width: 'md',
    }).closed;
    if (done === true) {
      await this.load();
    }
  }
}
