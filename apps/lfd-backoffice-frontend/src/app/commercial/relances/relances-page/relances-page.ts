import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { OrderReminderRowView, OrderRemindersView } from '@lfd/backoffice-contracts';
import { formatCents, IN_HOUSE_AMOUNT_WORD } from '@lfd/b2b-ui/order';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDataTableRowDetailDirective,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDateComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldPaginatorComponent,
  FoldPanelHostService,
  FoldSearchComponent,
  FoldViewToggleComponent,
  type FoldDataTableLabels,
  type FoldPaginatorLabels,
  type FoldTableColumn,
  type FoldTableEmpty,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { FROM_REMINDERS } from '../../../commandes/order-list-return';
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
  contactRoleLabel,
  dayOrdersSentence,
  expectedOrderBadge,
  hasOrdered,
  keptWhenHidingNever,
  matchesFilter,
  matchesSearch,
  orderedByLabel,
  parisDate,
  parisMoment,
  REMINDER_FILTERS,
  servedBySubAccounts,
  servedForDay,
  shortDay,
  type ReminderFilter,
} from '../order-reminders.model';
import { OrderRemindersService } from '../order-reminders.service';
import { ReminderContacts } from '../reminder-contacts/reminder-contacts';

const PAGE_SIZE = 50;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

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
 *
 * Le jour, le filtre, la recherche et la page vivent dans l'adresse : le retour
 * depuis une commande retrouve la liste telle qu'on l'a laissée.
 */
@Component({
  selector: 'app-relances-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDataTableRowDetailDirective,
    FoldInlineConfirmComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDateComponent,
    FoldEmptyStateComponent,
    FoldPaginatorComponent,
    FoldSearchComponent,
    FoldViewToggleComponent,
    ReminderContacts,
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
  private readonly route = inject(ActivatedRoute);
  private readonly opened = this.route.snapshot.queryParamMap;
  private readonly intents = new GestureIntents();

  /** Le jour choisi ; `null` = demain, qui suit le calendrier d'un écran resté ouvert. */
  private readonly chosenDay = signal<string | null>(dayParam(this.opened.get('date')));
  protected readonly day = signal(this.wantedDay());
  protected readonly state = signal<LoadState>('loading');
  /** Une relecture de fond a échoué : la liste affichée n'est plus à jour. */
  protected readonly stale = signal(false);
  private readonly view = signal<OrderRemindersView | null>(null);
  private sequence = 0;

  protected readonly filter = signal<ReminderFilter>(
    REMINDER_FILTERS.find((known) => known === this.opened.get('view')) ?? 'missing',
  );
  protected readonly search = signal(this.opened.get('q') ?? '');
  protected readonly hideNever = signal(this.opened.get('hideNever') !== '0');
  protected readonly page = signal(Math.max(1, Math.trunc(Number(this.opened.get('page'))) || 1));
  /** Les clients dont le contact est en train de s'écrire. */
  protected readonly pending = signal<ReadonlySet<string>>(new Set());

  protected readonly pageSize = PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly canNote = computed(() => this.permissions.can('b2b_companies:write'));
  protected readonly canReadOrders = computed(() => this.permissions.can('b2b_orders:read'));
  /** Dit à la commande ouverte que son retour ramène ici. */
  protected readonly fromReminders = { [FROM_REMINDERS]: true };
  protected readonly tableLabels: Partial<FoldDataTableLabels> = {
    expandRow: 'Voir tous les contacts',
    collapseRow: 'Masquer les contacts',
  };
  private readonly today = computed(() => this.view()?.today ?? parisToday());

  /** « demain » quand c'est demain, sinon le jour en clair. */
  protected readonly dayName = computed(() =>
    this.day() === shiftDay(this.today(), 1) ? 'demain' : shortDay(this.day()),
  );

  /** Les commandes du jour, et de combien de clients. */
  protected readonly dayOrders = computed(() => {
    const view = this.view();
    return view === null || this.state() !== 'ready'
      ? null
      : dayOrdersSentence(view, this.dayName());
  });

  private readonly searched = computed(() =>
    (this.view()?.rows ?? []).filter((row) => matchesSearch(row, this.search())),
  );
  protected readonly filters = computed<readonly FoldViewToggleOption[]>(() => {
    const labels: Readonly<Record<ReminderFilter, string>> = {
      missing: `Sans commande pour ${this.dayName()}`,
      ordered: `Commandé pour ${this.dayName()}`,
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
    ...(this.canNote() ? [{ key: 'actions', label: 'Signaler', width: '13rem' }] : []),
  ]);
  protected readonly rowKey = (row: OrderReminderRowView): string => row.companyId;
  protected readonly empty: FoldTableEmpty = {
    title: 'Aucun client dans cette liste',
    subtitle: 'Changez de filtre ou de recherche, ou décochez « Masquer jamais commandé ».',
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
    return this.searched().filter(
      (row) =>
        matchesFilter(row, filter, this.today()) &&
        (!this.hideNever() || keptWhenHidingNever(row, filter)),
    );
  }

  protected setDay(day: string): void {
    this.chosenDay.set(day === '' ? null : day);
    this.page.set(1);
    this.keepInAddress();
    void this.load();
  }

  protected setFilter(value: string): void {
    const filter = REMINDER_FILTERS.find((candidate) => candidate === value);
    if (filter === undefined) return;
    this.filter.set(filter);
    this.page.set(1);
    this.keepInAddress();
  }

  protected setSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
    this.keepInAddress();
  }

  protected setHideNever(hidden: boolean): void {
    this.hideNever.set(hidden);
    this.page.set(1);
    this.keepInAddress();
  }

  protected setPage(page: number): void {
    this.page.set(page);
    this.keepInAddress();
  }

  /** Une valeur par défaut n'encombre pas l'adresse. */
  private keepInAddress(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        date: this.chosenDay(),
        view: this.filter() === 'missing' ? null : this.filter(),
        q: this.search() || null,
        hideNever: this.hideNever() ? null : 0,
        page: this.page() > 1 ? this.page() : null,
      },
      replaceUrl: true,
    });
  }

  /** L'appel se signale en un clic : téléphone, aujourd'hui, sans note. */
  protected called(row: OrderReminderRowView): Promise<void> {
    const id = row.companyId;
    return this.whilePending(id, async () => {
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
      }
    });
  }

  /** Un clic de trop : le contact ne compte plus, et le précédent revient. */
  protected withdraw(row: OrderReminderRowView): Promise<void> {
    const contact = row.lastContact;
    if (contact === null) return Promise.resolve();
    return this.whilePending(row.companyId, async () => {
      try {
        await this.companies.withdrawContact(row.companyId, contact.contactId);
        this.notify.success(`Contact avec ${row.name} annulé.`);
        await this.refresh();
      } catch (error) {
        this.notify.error(error, `Le contact avec ${row.name} n’a pas été annulé.`);
      }
    });
  }

  /** Un seul geste à la fois par client. */
  private async whilePending(id: string, gesture: () => Promise<void>): Promise<void> {
    if (this.pending().has(id)) return;
    this.pending.update((ids) => new Set([...ids, id]));
    try {
      await gesture();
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
  /** Sous « Commandé pour demain » : « par 10 sous-comptes sur 14 », ou « 2 commandes ». */
  protected dayDetail(row: OrderReminderRowView): string | null {
    if (row.ordersForDay > 1) return `${row.ordersForDay} commandes`;
    if (!servedBySubAccounts(row) || row.subAccounts === null) return null;
    const { orderedForDay, count } = row.subAccounts;
    return `par ${orderedForDay} sous-compte${orderedForDay > 1 ? 's' : ''} sur ${count}`;
  }
  /** Le contact du principal vaut pour ses sous-comptes, qui n'ont souvent pas de numéro. */
  protected principalContact(row: OrderReminderRowView): string | null {
    const parent = this.view()?.rows.find((other) => other.companyId === row.parent?.id);
    return row.lastContact === null && parent?.lastContact
      ? `${parent.name} contacté : ${this.contactLabel(parent)}`
      : null;
  }
  /** Le HT commandé ; « Interne » pour un de nos restaurants, dont aucun prix ne se montre. */
  protected amountLabel(row: OrderReminderRowView): string {
    const cents = row.lastOrder?.pretaxCents ?? null;
    return cents === null ? IN_HOUSE_AMOUNT_WORD : `${formatCents(cents)} HT`;
  }
  protected readonly hasOrdered = hasOrdered;
  protected readonly servedForDay = servedForDay;
  protected readonly roleLabel = contactRoleLabel;
  protected readonly expectedOrderBadge = expectedOrderBadge;
  protected readonly orderedByLabel = orderedByLabel;
  protected readonly parisDate = parisDate;
  protected readonly parisMoment = parisMoment;
  protected readonly shortDay = shortDay;
}

/** Un jour lisible dans l'adresse, sinon le défaut. */
function dayParam(raw: string | null): string | null {
  return raw !== null && DAY_PATTERN.test(raw) ? raw : null;
}
