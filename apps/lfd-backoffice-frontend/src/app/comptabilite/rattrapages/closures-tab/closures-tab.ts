import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  POINTAGE_MAX_CLOSURES,
  type LegalEntityView,
  type PointageClosureGroupView,
  type PointageClosuresView,
  type PointageClosureView,
  type PointageHoldView,
  type PointageOrderView,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { day, euros } from '../../invoice-dossier-format';
import { LegalEntitiesService } from '../../legal-entities.service';
import {
  closuresWindow,
  closureTitle,
  countOf,
  holdSentence,
  POINTAGE_GAP_LABELS,
  modesLabel,
  periodLabel,
  retainedSentence,
  settlementLine,
  toPointSentence,
  verdictBadge,
  type VerdictBadge,
} from '../../pointage-wording';
import {
  ClosurePayerPanel,
  type ClosurePayerPanelData,
} from '../closure-payer-panel/closure-payer-panel';
import { PointageHoldCard } from '../pointage-hold-card/pointage-hold-card';

/** Un bon sous la ligne de sa facture. */
interface OrderLine {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly received: string;
  readonly settled: string;
  readonly total: string;
  readonly gaps: readonly string[];
  /** `pointed`, `to_point` (la facture l'attend), ou `free` (pas tenu d'être pointé). */
  readonly pointage: 'pointed' | 'to_point' | 'free';
}

const ORDER_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'received', label: 'Reçu le' },
  { key: 'order', label: 'Bon' },
  { key: 'settled', label: 'Soldé le' },
  { key: 'total', label: 'Total TTC', numeric: true },
  { key: 'gaps', label: 'Écarts' },
  { key: 'pointage', label: 'Pointage' },
];

/** Par date de réception, les bons sans date en dernier, puis par numéro. */
function orderLinesOf(orders: readonly PointageOrderView[]): readonly OrderLine[] {
  return [...orders]
    .sort(
      (a, b) =>
        (a.receivedOn ?? '9999').localeCompare(b.receivedOn ?? '9999') ||
        a.orderNumber.localeCompare(b.orderNumber),
    )
    .map((order) => ({
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      received: order.receivedOn === null ? '—' : day(order.receivedOn),
      settled: order.settledOn === null ? 'pas soldé' : day(order.settledOn),
      total: euros(order.totalCents),
      gaps: order.gaps.map((gap) => POINTAGE_GAP_LABELS[gap]),
      pointage: order.pointage !== null ? 'pointed' : order.heldForPointage ? 'to_point' : 'free',
    }));
}

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'payer', label: 'Client' },
  { key: 'period', label: 'Période' },
  { key: 'orders', label: 'Bons', numeric: true },
  { key: 'toPoint', label: 'À pointer', numeric: true },
  { key: 'verdict', label: 'Facture' },
  { key: 'actions', label: 'Actions' },
];

/** Une facture telle que la table l'écrit : le gabarit n'indexe rien. */
interface GroupRow {
  readonly key: string;
  readonly group: PointageClosureGroupView;
  readonly qualifier: string | null;
  /** Les bons de la facture, par date de réception, montrés sous la ligne. */
  readonly orders: readonly OrderLine[];
  readonly period: string;
  readonly badge: VerdictBadge;
  /** La phrase rouge d'une facture retenue, sous sa ligne ; `null` sinon. */
  readonly retained: string | null;
}

/** Une clôture telle que la carte la montre. */
interface ClosureCard {
  readonly closesAt: string;
  readonly title: string;
  readonly subtitle: string;
  /** Une clôture passée dont une facture a été retenue. */
  readonly retainedBadge: boolean;
  readonly countdown: string;
  readonly rows: readonly GroupRow[];
}

/**
 * **Rattrapages › Clôtures** (plan `le-pointage-et-les-rattrapages.md`,
 * § 27 et § 28) : les clôtures de l'entité — les instants où un groupe de
 * clients reçoit sa facture —, et pour chacune ses factures, ce qui reste à
 * pointer et leur sort si rien ne bouge. Les clôtures passées dont une facture
 * a été retenue restent en tête ; une facture retenue dit, en rouge, avant
 * quand l'émettre. Un client s'ouvre dans son panneau, où l'on pointe.
 *
 * Toutes les dates viennent du serveur, au calendrier même de l'émission ;
 * l'écran ne choisit que la fenêtre qu'il demande. Lecture sous
 * `b2b_accounting_adjustments:read`.
 */
@Component({
  selector: 'app-closures-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    PointageHoldCard,
    RouterLink,
  ],
  templateUrl: './closures-tab.html',
  styleUrl: './closures-tab.scss',
})
export class ClosuresTab {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /** Qui peut changer le réglage le voit au pied de la liste ; les autres en lisent la phrase. */
  protected readonly canChangeHold = computed(() => this.permissions.can('b2b_accounting:write'));

  protected readonly columns = COLUMNS;
  protected readonly maxClosures = POINTAGE_MAX_CLOSURES;
  protected readonly rowKey = (row: GroupRow): string => row.key;
  protected readonly hasNote = (row: GroupRow): boolean => row.retained !== null;
  protected readonly orderColumns = ORDER_COLUMNS;
  protected readonly orderKey = (line: OrderLine): string => line.orderId;
  protected line(line: OrderLine): OrderLine {
    return line;
  }
  /** Les bons s'affichent sous chaque ligne, ouverts d'office : toutes les clés. */
  protected openKeys(rows: readonly GroupRow[]): ReadonlySet<string> {
    return new Set(rows.filter((row) => row.orders.length > 0).map((row) => row.key));
  }

  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  protected readonly entityId = signal<string | null>(null);
  protected readonly view = signal<PointageClosuresView | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Les entités n'ont pas pu être lues : sans elles, aucune clôture ne se demande. */
  protected readonly entitiesError = signal<string | null>(null);

  protected readonly entityOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.entities().map((entity) => ({ value: entity.id, label: entity.name })),
  );

  /** Le réglage, tel que la vue le rend : éteint, rien n'est retenu. */
  protected readonly hold = computed<PointageHoldView | null>(() => this.view()?.hold ?? null);
  protected readonly holdLine = computed(() => {
    const hold = this.hold();
    return hold === null ? null : holdSentence(hold);
  });

  protected readonly cards = computed<readonly ClosureCard[]>(() => {
    const view = this.view();
    if (view === null) {
      return [];
    }
    return shownClosures(view.closures).map((closure) => cardOf(closure));
  });

  protected readonly truncated = computed(() => this.view()?.truncated === true);

  constructor() {
    void this.start();
  }

  /** Les entités vivantes, la première choisie, puis ses clôtures. */
  protected async start(): Promise<void> {
    this.loading.set(true);
    this.entitiesError.set(null);
    try {
      const living = (await this.entitiesApi.list()).filter((entity) => entity.archivedAt === null);
      this.entities.set(living);
      const known = living.some((entity) => entity.id === this.entityId());
      this.entityId.set(known ? this.entityId() : (living[0]?.id ?? null));
    } catch (caught) {
      this.entitiesError.set(httpErrorMessage(caught, 'Les entités émettrices sont illisibles.'));
      this.loading.set(false);
      return;
    }
    await this.load();
  }

  protected async choose(entityId: string): Promise<void> {
    if (entityId === this.entityId()) {
      return;
    }
    this.entityId.set(entityId);
    this.view.set(null);
    await this.load();
  }

  /** Lit les clôtures de l'entité ; un échec garde la liste d'avant (échec partiel). */
  protected async load(): Promise<void> {
    const entityId = this.entityId();
    if (entityId === null) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.loadError.set(null);
    const { from, to } = closuresWindow(parisToday());
    try {
      this.view.set(await this.api.closures(entityId, from, to));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les clôtures sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** Ouvre le client dans sa clôture ; un geste fait là-bas fait relire la liste. */
  protected async open(closesAt: string, group: PointageClosureGroupView): Promise<void> {
    const entityId = this.entityId();
    if (entityId === null) {
      return;
    }
    const changed = await this.panels.open<ClosurePayerPanelData, boolean>(ClosurePayerPanel, {
      data: {
        entityId,
        closesAt,
        payerCompanyId: group.payerCompanyId,
        payerName: group.payerName,
      },
    }).closed;
    if (changed === true) {
      await this.load();
    }
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: GroupRow): GroupRow {
    return row;
  }
}

/**
 * Les clôtures montrées : à venir, ou passées avec une facture encore à dire
 * (retenue, reprise, pas encore émise) ; les passées retenues d'abord, puis
 * l'ordre du calendrier.
 */
function shownClosures(closures: readonly PointageClosureView[]): readonly PointageClosureView[] {
  const rank = (closure: PointageClosureView): number =>
    closure.passed && closure.retainedCount > 0 ? 0 : 1;
  return closures
    .filter((closure) => !closure.passed || closure.groups.length > 0)
    .map((closure, index) => ({ closure, index }))
    .sort((a, b) => rank(a.closure) - rank(b.closure) || a.index - b.index)
    .map(({ closure }) => closure);
}

function cardOf(closure: PointageClosureView): ClosureCard {
  const payers = new Set(closure.groups.map((group) => group.payerCompanyId)).size;
  const retained =
    closure.retainedCount === 0
      ? null
      : closure.passed
        ? countOf(closure.retainedCount, 'facture retenue', 'factures retenues')
        : countOf(closure.retainedCount, 'facture sera retenue', 'factures seront retenues');
  const parts = [
    modesLabel(closure.modes),
    countOf(payers, 'client', 'clients'),
    countOf(closure.orderCount, 'bon', 'bons'),
    retained,
  ].filter((part): part is string => part !== null && part !== '');
  return {
    closesAt: closure.closesAt,
    title: closureTitle(closure.issuesAt),
    subtitle: parts.join(' · '),
    retainedBadge: closure.passed && closure.retainedCount > 0,
    countdown: toPointSentence(closure.toPointCount, closure.issuesAt, closure.passed),
    rows: closure.groups.map((group, index) => ({
      key: `${group.payerCompanyId}|${group.mandateReference ?? ''}|${group.budgetCommitmentNumber ?? ''}|${String(index)}`,
      group,
      qualifier: settlementLine(group),
      orders: orderLinesOf(group.orders ?? []),
      period: periodLabel(group.periodStartsAt, closure.closesAt),
      badge: verdictBadge(group.verdict, closure.passed, group.resumedOn),
      retained:
        group.verdict === 'retained' ? retainedSentence(group.retainedUntil, closure.passed) : null,
    })),
  };
}
