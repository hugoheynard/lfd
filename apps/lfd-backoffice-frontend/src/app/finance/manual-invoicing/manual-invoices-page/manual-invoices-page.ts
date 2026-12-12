import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { companyDisplayName, type LegalEntityRecordView } from '@lfd/contracts';
import type {
  AccountingActivityView,
  ManualInvoiceSummaryView,
  ManualInvoicesQuery,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldComboboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDateComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { LegalEntityRecordsService } from '../../../comptabilite/legal-entity-records.service';
import { day, euros } from '../../../comptabilite/invoice-dossier-format';
import type { AdminCompany } from '../../../comptes-clients/admin-company';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { BUYER_KIND_LABELS } from '../manual-invoice-format';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'number', label: 'Numéro' },
  { key: 'issuedOn', label: 'Émise le' },
  { key: 'buyer', label: 'Acheteur' },
  { key: 'activity', label: 'Activité' },
  { key: 'total', label: 'TTC', numeric: true },
  { key: 'credits', label: 'Avoirs' },
  { key: 'remaining', label: 'Reste avoirable', numeric: true },
];

/** Au-delà, la recherche d'un client n'affiche plus rien d'utile. */
const BUYER_RESULTS_MAX = 20;

/**
 * **Comptabilité › Factures libres** (`plan-facture-libre.md`, § 2.12
 * septies) : les factures saisies à la main, leurs avoirs et ce qu'un avoir
 * peut encore reprendre, filtrées par entité, période, acheteur et activité.
 *
 * Les listes de l'entité et de l'activité sont servies sous
 * `company_finance:read`, celle des clients sous `b2b_companies:read` : sans
 * ces droits, le filtre correspondant n'est pas offert, la liste reste.
 */
@Component({
  selector: 'app-manual-invoices-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldComboboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDateComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './manual-invoices-page.html',
  styleUrl: './manual-invoices-page.scss',
})
export class ManualInvoicesPage {
  private readonly api = inject(ManualInvoicesService);
  private readonly references = inject(ManualInvoicingReferencesService);
  private readonly entitiesApi = inject(LegalEntityRecordsService);
  private readonly companiesApi = inject(AdminCompaniesService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canFinance = computed(() => this.permissions.can('company_finance:read'));
  protected readonly canIssue = computed(
    () =>
      this.permissions.can('manual_invoices:write') && this.permissions.can('company_finance:read'),
  );
  private readonly canCompanies = computed(() => this.permissions.can('b2b_companies:read'));

  protected readonly legalEntityId = signal<string | null>(null);
  protected readonly activityId = signal<string | null>(null);
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly buyerId = signal<string | null>(null);

  protected readonly rows = signal<readonly ManualInvoiceSummaryView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Les listes des filtres : leur échec laisse la liste, et le dit. */
  protected readonly filtersError = signal<string | null>(null);

  private readonly entities = signal<readonly LegalEntityRecordView[]>([]);
  private readonly activities = signal<readonly AccountingActivityView[]>([]);
  private readonly companies = signal<readonly AdminCompany[]>([]);
  protected readonly buyerOptions = signal<readonly FoldSelectOption<string>[]>([]);
  protected readonly searchingBuyers = signal(false);

  protected readonly entityOptions = computed(() =>
    this.entities().map((entity) => ({ value: entity.id, label: entity.name })),
  );
  protected readonly activityOptions = computed(() =>
    this.activities().map((activity) => ({ value: activity.id, label: activity.name })),
  );

  protected readonly query = computed<ManualInvoicesQuery>(() => {
    const legalEntityId = this.legalEntityId();
    const activityId = this.activityId();
    const buyerId = this.buyerId();
    return {
      ...(legalEntityId === null ? {} : { legalEntityId }),
      ...(activityId === null ? {} : { activityId }),
      ...(this.from() === '' ? {} : { from: this.from() }),
      ...(this.to() === '' ? {} : { to: this.to() }),
      ...(buyerId === null ? {} : { buyerId }),
    };
  });

  protected readonly filtered = computed(() => Object.keys(this.query()).length > 0);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ManualInvoiceSummaryView): string => row.id;
  protected readonly buyerKinds = BUYER_KIND_LABELS;
  protected readonly day = day;
  protected readonly euros = euros;

  private searchSequence = 0;

  constructor() {
    void this.loadFilters();
    effect(() => {
      const query = this.query();
      untracked(() => void this.load(query));
    });
  }

  protected async load(query: ManualInvoicesQuery = this.query()): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.rows.set((await this.api.list(query)).invoices);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les factures libres sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected kindLabel(row: ManualInvoiceSummaryView): string {
    return this.buyerKinds[row.buyerKind];
  }

  protected creditsOf(row: ManualInvoiceSummaryView): string {
    return row.creditNotes.map((note) => note.number).join(', ');
  }

  protected clearFilters(): void {
    this.legalEntityId.set(null);
    this.activityId.set(null);
    this.from.set('');
    this.to.set('');
    this.buyerId.set(null);
  }

  /** Les ponctuels par le serveur, les clients parmi ceux déjà lus. */
  protected async searchBuyers(term: string): Promise<void> {
    const text = term.trim();
    const sequence = ++this.searchSequence;
    if (text === '') {
      this.buyerOptions.set([]);
      return;
    }
    this.searchingBuyers.set(true);
    const lowered = text.toLocaleLowerCase('fr');
    const companies = this.companies()
      .map((company) => ({ value: company.id, label: `${companyDisplayName(company)} · client` }))
      .filter((option) => option.label.toLocaleLowerCase('fr').includes(lowered))
      .slice(0, BUYER_RESULTS_MAX);
    try {
      const { buyers } = await this.api.searchOneOffBuyers(text, null);
      if (sequence !== this.searchSequence) {
        return;
      }
      this.buyerOptions.set([
        ...companies,
        ...buyers.map((buyer) => ({
          value: buyer.id,
          label: `${buyer.name} · ${buyer.kind === 'person' ? 'particulier' : 'pro ponctuel'}`,
        })),
      ]);
    } catch {
      if (sequence === this.searchSequence) {
        this.buyerOptions.set(companies);
      }
    } finally {
      if (sequence === this.searchSequence) {
        this.searchingBuyers.set(false);
      }
    }
  }

  private async loadFilters(): Promise<void> {
    try {
      const [entities, activities, companies] = await Promise.all([
        this.canFinance() ? this.entitiesApi.list() : Promise.resolve([]),
        this.canFinance()
          ? this.references.activities().then((view) => view.activities)
          : Promise.resolve([]),
        this.canCompanies() ? this.companiesApi.list() : Promise.resolve([]),
      ]);
      this.entities.set(entities);
      this.activities.set(activities);
      this.companies.set(companies);
    } catch (caught) {
      this.filtersError.set(
        httpErrorMessage(caught, 'Les entités, les activités ou les clients sont illisibles.'),
      );
    }
  }
}
