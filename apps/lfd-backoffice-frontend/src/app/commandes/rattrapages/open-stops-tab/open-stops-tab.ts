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
import {
  instantToLocal,
  OPEN_STOPS_DEFAULT_PAGE_SIZE,
  type DeliveryStopOrderState,
  type OpenStopView,
} from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPaginatorComponent,
  FoldPanelHostService,
  type FoldBadgeVariant,
  type FoldPaginatorLabels,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { roundLabel } from '../../../livraison/delivery-rounds';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { clockLabel } from '../../../comptabilite/handover-adjustment-wording';
import { day } from '../../../comptabilite/invoice-dossier-format';
import {
  StopAdjustmentDialog,
  type StopAdjustmentDialogData,
} from '../stop-adjustment-dialog/stop-adjustment-dialog';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'round', label: 'Tournée' },
  { key: 'departure', label: 'Départ' },
  { key: 'order', label: 'Commande' },
  { key: 'customer', label: 'Client' },
  { key: 'address', label: 'Adresse' },
  { key: 'state', label: 'Commande au commerce' },
  { key: 'actions', label: 'Actions' },
];

/** L'état de la commande, dit seulement quand il ferme d'avance l'issue. */
const STATE_BADGES: Readonly<
  Partial<
    Record<DeliveryStopOrderState, { readonly label: string; readonly variant: FoldBadgeVariant }>
  >
> = {
  handed_over: { label: 'Déjà retirée au comptoir', variant: 'success' },
  cancelled: { label: 'Annulée', variant: 'warning' },
};

/** Le paginator parle anglais par défaut ; cet écran, non. */
const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Arrêts par page',
  perPage: 'par page',
  nav: 'Pagination des arrêts ouverts',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucun arrêt',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

/** Une ligne telle que la table l'écrit : le gabarit n'indexe rien. */
interface OpenStopRow {
  readonly stop: OpenStopView;
  readonly stopId: string;
  /** « Kangoo · passage 2 — 28 nov. 2026 ». */
  readonly round: string;
  /** « 7 h 12 », ou « 27 nov. 2026, 22 h 40 » quand la tournée est partie la veille. */
  readonly departure: string;
  readonly orderNumber: string;
  readonly customer: string;
  readonly address: string;
  readonly badge: { readonly label: string; readonly variant: FoldBadgeVariant } | null;
}

/**
 * **Rattrapages › Arrêts ouverts** (plan `le-pointage-et-les-rattrapages.md` B2, § 19 « P4, précisé ») : les arrêts restés sans sort des
 * tournées parties — rentrées, ou d'un jour passé jamais rentrées —, une page
 * à la fois. « Constater l'arrêt » demande `b2b_accounting_adjustments:write` ;
 * sans ce droit, la liste se lit et le geste est masqué.
 */
@Component({
  selector: 'app-open-stops-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPaginatorComponent,
  ],
  templateUrl: './open-stops-tab.html',
  styleUrl: './open-stops-tab.scss',
})
export class OpenStopsTab {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly stops = signal<readonly OpenStopView[]>([]);
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly pageSize = OPEN_STOPS_DEFAULT_PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly canWrite = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: OpenStopRow): string => row.stopId;
  protected readonly rows = computed<readonly OpenStopRow[]>(() =>
    this.stops().map((stop) => ({
      stop,
      stopId: stop.stopId,
      round: `${roundLabel(stop)} — ${day(stop.serviceDay)}`,
      departure: departureOf(stop),
      orderNumber: stop.orderNumber === '' ? 'sans numéro' : stop.orderNumber,
      customer: stop.customerLabel === '' ? '—' : stop.customerLabel,
      address: stop.address === '' ? '—' : stop.address,
      badge: STATE_BADGES[stop.orderState] ?? null,
    })),
  );

  /** Le client cherché, posé par la page ; une recherche relit depuis la page 1. */
  readonly search = input('');

  constructor() {
    effect(() => {
      this.search();
      untracked(() => void this.load(1));
    });
  }

  /**
   * Lit une page. Un échec garde la page d'avant à l'écran (échec partiel) ;
   * le numéro de page ne change qu'avec la liste qu'il désigne.
   */
  protected async load(page: number): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const view = await this.api.openStops(page, this.pageSize, this.search());
      const lastPage = Math.max(1, Math.ceil(view.total / this.pageSize));
      if (view.stops.length === 0 && page > lastPage) {
        // La dernière page s'est vidée (un arrêt constaté) : on recule d'une page.
        await this.load(lastPage);
        return;
      }
      this.stops.set(view.stops);
      this.total.set(view.total);
      this.page.set(view.page);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les arrêts ouverts sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected async resolve(stop: OpenStopView): Promise<void> {
    const done = await this.panels.open<StopAdjustmentDialogData, boolean>(StopAdjustmentDialog, {
      data: { stop },
    }).closed;
    if (done !== true) {
      return;
    }
    // La ligne sort tout de suite ; la relecture confirme ce que le serveur sait.
    this.stops.update((list) => list.filter((row) => row.stopId !== stop.stopId));
    this.total.update((count) => Math.max(0, count - 1));
    const order = stop.orderNumber === '' ? 'de la commande' : `de la commande ${stop.orderNumber}`;
    this.notify.success(`Arrêt ${order} constaté.`);
    await this.load(this.page());
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: OpenStopRow): OpenStopRow {
    return row;
  }
}

/** L'heure de départ à Paris, précédée du jour s'il n'est pas celui de la tournée. */
function departureOf(stop: OpenStopView): string {
  const local = instantToLocal(new Date(stop.departedAt));
  const time = clockLabel(local.time);
  return local.day === stop.serviceDay ? time : `${day(local.day)}, ${time}`;
}
