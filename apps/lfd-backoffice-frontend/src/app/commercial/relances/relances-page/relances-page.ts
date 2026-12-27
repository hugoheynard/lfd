import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { OrderReminderRowView, OrderRemindersView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDateComponent,
  FoldEmptyStateComponent,
  FoldPaginatorComponent,
  FoldPanelHostService,
  FoldSearchComponent,
  FoldViewToggleComponent,
  type FoldPaginatorLabels,
  type FoldTableColumn,
  type FoldTableEmpty,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { dialogSide } from '../../../b2b/reglages/delivery-zones-section/delivery-audiences';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { STATUS_LABELS } from '../../../comptes-clients/admin-company';
import {
  CONTACT_MODE_LABELS,
  NoteContactPanel,
} from '../../../fiche-client/panels/note-contact-panel/note-contact-panel';
import { NotifyService } from '../../../notify.service';
import { shiftDay } from '../../../production/previsionnel/previsionnel-range';
import { GestureIntents } from '../../../shared/gesture-intents';
import { parisToday } from '../../../shared/paris-today';
import { watchGlobalSubjects } from '../../../shared/version/watch-global-subjects';
import {
  byGroup,
  contactedToday,
  expectedOrderBadge,
  matchesFilter,
  matchesSearch,
  orderedByLabel,
  parisDate,
  parisMoment,
  REMINDER_FILTERS,
  shortDay,
  type ReminderFilter,
} from '../order-reminders.model';
import { OrderRemindersService } from '../order-reminders.service';

const PAGE_SIZE = 50;

const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Clients par page',
  perPage: 'par page',
  nav: 'Pagination des clients',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucun client',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Commercial › Relances** : tous les clients et sous-comptes, qui n'a jamais
 * commandé, qui n'a rien pour demain, qui l'équipe a appelé, et si une commande
 * a suivi — du client ou de l'équipe.
 *
 * La liste se relit dès qu'une commande bouge (`orders-all`) : un client qui
 * vient de commander quitte la coupe « sans commande » sans qu'on recharge.
 */
@Component({
  selector: 'app-relances-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDateComponent,
    FoldEmptyStateComponent,
    FoldPaginatorComponent,
    FoldSearchComponent,
    FoldViewToggleComponent,
    RouterLink,
  ],
  templateUrl: './relances-page.html',
  styleUrl: './relances-page.scss',
})
export class RelancesPage {
  private readonly api = inject(OrderRemindersService);
  private readonly companies = inject(AdminCompaniesService);
  private readonly notify = inject(NotifyService);
  private readonly panelHost = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();

  /** Le jour choisi ; `null` = demain, qui suit le calendrier d'un écran resté ouvert. */
  private readonly chosenDay = signal<string | null>(null);
  protected readonly day = signal(this.wantedDay());
  protected readonly state = signal<LoadState>('loading');
  /** Une relecture de fond a échoué : la liste affichée n'est plus à jour. */
  protected readonly stale = signal(false);
  private readonly view = signal<OrderRemindersView | null>(null);
  private sequence = 0;

  protected readonly filter = signal<ReminderFilter>('missing');
  protected readonly search = signal('');
  protected readonly page = signal(1);
  /** Les clients dont le contact est en train de s'écrire. */
  protected readonly pending = signal<ReadonlySet<string>>(new Set());

  protected readonly pageSize = PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly canNote = computed(() => this.permissions.can('b2b_companies:write'));
  private readonly today = computed(() => this.view()?.today ?? parisToday());

  /** « demain » quand c'est demain, sinon le jour en clair. */
  protected readonly dayName = computed(() =>
    this.day() === shiftDay(this.today(), 1) ? 'demain' : shortDay(this.day()),
  );

  private readonly searched = computed(() =>
    (this.view()?.rows ?? []).filter((row) => matchesSearch(row, this.search())),
  );
  protected readonly filters = computed<readonly FoldViewToggleOption[]>(() => {
    const labels: Readonly<Record<ReminderFilter, string>> = {
      missing: `Sans commande pour ${this.dayName()}`,
      never: 'Jamais commandé',
      contacted: 'Contactés aujourd’hui',
      converted: 'Commandé après contact',
      all: 'Tous',
    };
    return REMINDER_FILTERS.map((value) => ({
      value,
      label: `${labels[value]} · ${this.rowsOf(value).length}`,
    }));
  });
  protected readonly rows = computed(() => [...this.rowsOf(this.filter())].sort(byGroup));
  /** Une relecture peut raccourcir la liste sous la page affichée. */
  protected readonly currentPage = computed(() =>
    Math.min(this.page(), Math.max(1, Math.ceil(this.rows().length / PAGE_SIZE))),
  );
  protected readonly paged = computed(() =>
    this.rows().slice((this.currentPage() - 1) * PAGE_SIZE, this.currentPage() * PAGE_SIZE),
  );

  protected readonly columns = computed<readonly FoldTableColumn<OrderReminderRowView>[]>(() => [
    { key: 'company', label: 'Client' },
    { key: 'phone', label: 'À appeler', width: '9rem' },
    { key: 'situation', label: 'Commande', width: '12rem' },
    { key: 'contact', label: 'Contact et suite', width: '14rem' },
    ...(this.canNote() ? [{ key: 'actions', label: 'Signaler', width: '11rem' }] : []),
  ]);
  protected readonly rowKey = (row: OrderReminderRowView): string => row.companyId;
  protected readonly empty: FoldTableEmpty = {
    title: 'Aucun client dans cette liste',
    subtitle: 'Changez de filtre ou de recherche pour retrouver les autres clients.',
  };

  constructor() {
    void this.load();
    watchGlobalSubjects(['orders-all', 'companies'], () => this.refresh());
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    await this.read(() => this.state.set('error'));
  }

  /** Relit sans vider l'écran ; un échec le dit et garde la liste. */
  private refresh(): Promise<void> {
    return this.read(() => {
      if (this.view() === null) this.state.set('error');
      else this.stale.set(true);
    });
  }

  private async read(failed: () => void): Promise<void> {
    const mine = ++this.sequence;
    const day = this.wantedDay();
    this.day.set(day);
    try {
      const view = await this.api.read(day);
      if (mine !== this.sequence) return;
      this.view.set(view);
      this.stale.set(false);
      this.state.set('ready');
    } catch {
      if (mine === this.sequence) failed();
    }
  }

  private wantedDay(): string {
    return this.chosenDay() ?? shiftDay(parisToday(), 1);
  }

  private rowsOf(filter: ReminderFilter): readonly OrderReminderRowView[] {
    return this.searched().filter((row) => matchesFilter(row, filter, this.today()));
  }

  protected setDay(day: string): void {
    this.chosenDay.set(day === '' ? null : day);
    this.page.set(1);
    void this.load();
  }

  protected setFilter(value: string): void {
    const filter = REMINDER_FILTERS.find((candidate) => candidate === value);
    if (filter === undefined) return;
    this.filter.set(filter);
    this.page.set(1);
  }

  protected setSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
  }

  /** L'appel se signale en un clic : téléphone, aujourd'hui, sans note. */
  protected async called(row: OrderReminderRowView): Promise<void> {
    const id = row.companyId;
    if (this.pending().has(id)) return;
    this.pending.update((ids) => new Set([...ids, id]));
    try {
      await this.companies.noteContact(
        id,
        { mode: 'phone', date: parisToday() },
        this.intents.keyFor(id),
      );
      this.intents.done(id);
      this.notify.success(`Appel noté pour ${row.name}.`);
      await this.refresh();
    } catch (error) {
      this.notify.error(error, `L’appel à ${row.name} n’a pas été noté.`);
    } finally {
      this.pending.update((ids) => new Set([...ids].filter((other) => other !== id)));
    }
  }

  /** Un autre mode, un autre jour ou une note : le panneau de la fiche. */
  protected noteOther(row: OrderReminderRowView): void {
    const ref = this.panelHost.open(NoteContactPanel, {
      side: dialogSide(),
      data: { companyId: row.companyId, companyName: row.name },
    });
    void ref.closed.then((noted) => {
      if (noted === true) void this.refresh();
    });
  }

  protected open(row: OrderReminderRowView): void {
    void this.router.navigate(['/comptes-clients', row.companyId]);
  }

  // `let-row` n'est pas typé : on entre par des méthodes qui rendent la ligne typée.
  protected isContactedToday(row: OrderReminderRowView): boolean {
    return contactedToday(row, this.today());
  }
  protected statusLabel(row: OrderReminderRowView): string {
    return STATUS_LABELS[row.status];
  }
  protected contactLabel(row: OrderReminderRowView): string {
    const contact = row.lastContact;
    if (contact === null) return '—';
    const when = this.isContactedToday(row) ? 'aujourd’hui' : shortDay(contact.day);
    return `${CONTACT_MODE_LABELS[contact.mode]}, ${when}`;
  }
  protected readonly expectedOrderBadge = expectedOrderBadge;
  protected readonly orderedByLabel = orderedByLabel;
  protected readonly parisDate = parisDate;
  protected readonly parisMoment = parisMoment;
  protected readonly shortDay = shortDay;
}
