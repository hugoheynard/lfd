import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  POINTAGE_MAX_ORDERS,
  POINTAGE_NOTE_MAX,
  type PointageClosurePayerGroupView,
  type PointageClosurePayerView,
  type PointageOrderView,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelHostService,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { day, euros } from '../../invoice-dossier-format';
import { MonthlyInvoicesService } from '../../monthly-invoices.service';
import {
  blockersSentence,
  closureTitle,
  countOf,
  groupQualifier,
  issueOutcomeFor,
  periodLabel,
  POINTAGE_GAP_LABELS,
  pointedSentence,
  retainedSentence,
  verdictBadge,
  type VerdictBadge,
} from '../../pointage-wording';
import {
  ObservedCancellationDialog,
  type KeptOrderChoice,
  type ObservedCancellationDialogData,
} from '../observed-cancellation-dialog/observed-cancellation-dialog';

/** Ce que le panneau reçoit : l'entité, la clôture et le client qu'on y ouvre. */
export interface ClosurePayerPanelData {
  readonly entityId: string;
  readonly closesAt: string;
  readonly payerCompanyId: string;
  readonly payerName: string;
}

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'select', label: 'Sélection' },
  { key: 'order', label: 'Bon' },
  { key: 'received', label: 'Livré le' },
  { key: 'settled', label: 'Soldé le' },
  { key: 'total', label: 'Total TTC', numeric: true },
  { key: 'gaps', label: 'Écarts' },
  { key: 'pointage', label: 'Pointage' },
  { key: 'actions', label: 'Actions' },
];

/** Un bon tel que la table l'écrit : le gabarit n'indexe rien. */
interface OrderRow {
  readonly order: PointageOrderView;
  readonly orderId: string;
  readonly received: string;
  readonly settled: string;
  readonly total: string;
  readonly gaps: readonly string[];
  /** « Pointé le … », ou rien. */
  readonly pointed: string | null;
  /** Se pointe : sans écart, pas encore pointé, et le droit d'écrire. */
  readonly selectable: boolean;
  /** « Constater l'annulation » s'offre : pas pointé, aucune proposition qui attend, le droit d'écrire. */
  readonly cancellable: boolean;
}

/** Une facture du client à cette clôture, telle que le panneau la montre. */
interface GroupCard {
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: VerdictBadge;
  /** La phrase rouge d'une facture retenue ; `null` hors d'une facture retenue. */
  readonly retained: string | null;
  readonly blockers: string | null;
  readonly retainedMessage: string | null;
  readonly payerBlockers: readonly string[];
  /** « Émettre » s'offre : clôture passée, facture retenue, rien à pointer. */
  readonly issuable: boolean;
  readonly rows: readonly OrderRow[];
}

/**
 * **Un client dans sa clôture** (plan `plan-pointage-avant-facture.md`,
 * § 17, § 27 et § 28) : ses factures — une par mandat et engagement, comme
 * l'émission les range —, leurs bons, leur pointage vivant et leurs écarts.
 *
 * Un panneau plutôt qu'une page : un seul sujet, lu de haut en bas, et la
 * liste des clôtures reste derrière pour passer au client suivant.
 *
 * - « Pointer » prend la sélection en un geste, avec une note facultative ; un
 *   bon qui a un écart ne se sélectionne pas. Le serveur refuse le lot EN
 *   ENTIER si l'un ne se pointe pas, et sa phrase nomme les bons fautifs :
 *   elle s'affiche telle quelle, la sélection reste.
 * - « Dépointer » remet un bon « à pointer ».
 * - « Émettre la facture de cette clôture » rejoue l'émission de la clôture
 *   (la route de la facture, `b2b_accounting:write`) quand une facture
 *   passée est retenue et que tout est pointé.
 *
 * - « Constater l'annulation » d'un bon qui ne partira jamais (§ 29) ouvre
 *   son dialogue par-dessus ; la proposition faite, le bon porte l'écart
 *   « un rattrapage proposé attend sa validation » jusqu'à la décision.
 *
 * Pointer, dépointer et proposer demandent `b2b_accounting_adjustments:write`.
 * Le panneau se ferme sur `true` quand un geste a abouti : la liste se relit.
 */
@Component({
  selector: 'app-closure-payer-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './closure-payer-panel.html',
  styleUrl: './closure-payer-panel.scss',
})
export class ClosurePayerPanel implements FoldPanelContent<ClosurePayerPanelData>, OnInit {
  static readonly foldPanel: FoldPanelDefaults = { width: 'xl', surface: 'solid' };

  readonly data = input.required<ClosurePayerPanelData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly invoices = inject(MonthlyInvoicesService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  protected readonly columns = COLUMNS;
  protected readonly noteMax = POINTAGE_NOTE_MAX;
  protected readonly rowKey = (row: OrderRow): string => row.orderId;

  protected readonly view = signal<PointageClosurePayerView | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly selection = signal<ReadonlySet<string>>(new Set());
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  /** Le refus du dernier geste, tel que le serveur l'a rédigé. */
  protected readonly refusal = signal<string | null>(null);
  /** Un geste a abouti : la liste des clôtures se relira à la fermeture. */
  private readonly changed = signal(false);

  protected readonly canWrite = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );
  protected readonly canIssue = computed(() => this.permissions.can('b2b_accounting:write'));
  private readonly myStaffId = computed(() => this.permissions.identity()?.id ?? null);

  protected readonly subtitle = computed(() => {
    const view = this.view();
    const closesAt = view?.issuesAt ?? null;
    return closesAt === null ? 'Sa clôture' : `Facture du ${closureTitle(closesAt).toLowerCase()}`;
  });

  protected readonly groups = computed<readonly GroupCard[]>(() => {
    const view = this.view();
    return view === null ? [] : view.groups.map((group) => this.cardOf(view, group));
  });

  /** Les bons qui se pointent, tous groupes confondus. */
  private readonly selectableIds = computed(() =>
    this.groups().flatMap((group) =>
      group.rows.filter((row) => row.selectable).map((row) => row.orderId),
    ),
  );

  protected readonly selectedCount = computed(() => this.selection().size);
  protected readonly selectableCount = computed(() => this.selectableIds().length);
  protected readonly tooMany = computed(() => this.selectedCount() > POINTAGE_MAX_ORDERS);
  protected readonly noteTooLong = computed(() => this.note().length > this.noteMax);
  protected readonly noteHint = computed(
    () =>
      `Facultative, gardée avec le pointage. ${String(this.note().length)} / ${String(this.noteMax)} caractères.`,
  );
  protected readonly canPoint = computed(
    () =>
      this.canWrite() &&
      this.selectedCount() > 0 &&
      !this.tooMany() &&
      !this.noteTooLong() &&
      !this.busy(),
  );
  protected readonly pointLabel = computed(() =>
    this.selectedCount() === 0
      ? 'Pointer la sélection'
      : `Pointer ${countOf(this.selectedCount(), 'bon', 'bons')}`,
  );
  protected readonly tooManySentence = `Un pointage prend ${String(POINTAGE_MAX_ORDERS)} bons au plus : retirez-en de la sélection.`;

  // Pas au constructeur : `data` n'est posé qu'après.
  ngOnInit(): void {
    void this.load();
  }

  /** Lit le client dans sa clôture ; un échec garde ce qui était à l'écran. */
  protected async load(): Promise<void> {
    const { entityId, closesAt, payerCompanyId } = this.data();
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const view = await this.api.closurePayer(entityId, closesAt, payerCompanyId);
      this.view.set(view);
      // Un bon qui ne se pointe plus (pointé ailleurs, un écart apparu) sort de la sélection.
      const still = new Set(this.selectableIds());
      this.selection.update((chosen) => new Set([...chosen].filter((id) => still.has(id))));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Ce client est illisible dans sa clôture.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(orderId: string, checked: boolean): void {
    this.selection.update((chosen) => {
      const next = new Set(chosen);
      if (checked) {
        next.add(orderId);
      } else {
        next.delete(orderId);
      }
      return next;
    });
  }

  protected selectAll(): void {
    this.selection.set(new Set(this.selectableIds()));
  }

  protected clearSelection(): void {
    this.selection.set(new Set());
  }

  protected isSelected(orderId: string): boolean {
    return this.selection().has(orderId);
  }

  /** « Pointer » la sélection, en un geste ; la clé suit le contenu du geste. */
  protected async point(): Promise<void> {
    if (!this.canPoint()) {
      return;
    }
    const { closesAt, payerCompanyId } = this.data();
    const orderIds = [...this.selection()].sort();
    const note = this.note().trim();
    const subject = `point:${payerCompanyId}:${closesAt}:${orderIds.join(',')}:${note}`;
    await this.gesture(async () => {
      await this.api.pointOrders(
        closesAt,
        payerCompanyId,
        { orderIds, note },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.selection.set(new Set());
      this.note.set('');
      this.notify.success(`${countOf(orderIds.length, 'bon pointé', 'bons pointés')}.`);
    }, 'Les bons n’ont pas pu être pointés.');
  }

  /** « Dépointer » un bon : il redevient « à pointer ». */
  protected async retract(order: PointageOrderView): Promise<void> {
    if (!this.canWrite()) {
      return;
    }
    const subject = `retract:${order.orderId}`;
    await this.gesture(async () => {
      await this.api.retractPointage(order.orderId, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success(`Le bon ${order.orderNumber} est de nouveau à pointer.`);
    }, 'Le bon n’a pas pu être dépointé.');
  }

  /**
   * « Émettre la facture de cette clôture » : la route de la facture émet la
   * clôture entière ; seul ce qu'elle a fait pour ce client est dit.
   */
  protected async issue(): Promise<void> {
    if (!this.canIssue()) {
      return;
    }
    const { entityId, closesAt, payerCompanyId } = this.data();
    await this.gesture(async () => {
      const report = await this.invoices.issue({
        legalEntityId: entityId,
        periodClosesAt: closesAt,
      });
      const outcome = issueOutcomeFor(report, payerCompanyId);
      if (outcome.issued) {
        this.notify.success(outcome.text);
      } else {
        this.refusal.set(outcome.text);
      }
    }, 'La facture n’a pas pu être émise.');
  }

  /**
   * « Constater l'annulation » : le dialogue s'empile sur le panneau, avec les
   * autres bons de ce client pour la commande gardée d'un doublon.
   */
  protected async proposeCancellation(order: PointageOrderView): Promise<void> {
    if (!this.canWrite()) {
      return;
    }
    const keptChoices: KeptOrderChoice[] = this.groups()
      .flatMap((group) => group.rows)
      .filter((row) => row.orderId !== order.orderId)
      .map((row) => ({
        orderId: row.orderId,
        label: `${row.order.orderNumber} — livré le ${row.received} — ${row.total}`,
      }));
    const proposed = await this.panels.open<ObservedCancellationDialogData, boolean>(
      ObservedCancellationDialog,
      {
        stack: true,
        data: {
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          payerName: this.data().payerName,
          keptChoices,
        },
      },
    ).closed;
    if (proposed !== true) {
      return;
    }
    this.notify.success('Proposée : une autre personne doit la valider.');
    this.changed.set(true);
    await this.load();
  }

  protected close(): void {
    this.ref.close(this.changed());
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: OrderRow): OrderRow {
    return row;
  }

  /** Un geste : refus affiché, relecture dans tous les cas où le serveur a pu écrire. */
  private async gesture(run: () => Promise<void>, fallback: string): Promise<void> {
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await run();
      this.changed.set(true);
      await this.load();
    } catch (caught) {
      this.refusal.set(httpErrorMessage(caught, fallback));
    } finally {
      this.busy.set(false);
    }
  }

  private cardOf(view: PointageClosurePayerView, group: PointageClosurePayerGroupView): GroupCard {
    const qualifier = groupQualifier(group);
    const retained = group.verdict === 'retained';
    return {
      key: `${group.mandateReference ?? ''}|${group.budgetCommitmentNumber ?? ''}`,
      title: qualifier === null ? 'Facture' : `Facture — ${qualifier}`,
      subtitle: `${periodLabel(group.periodStartsAt, view.closesAt)} · ${countOf(group.orderCount, 'bon', 'bons')}`,
      badge: verdictBadge(group.verdict, view.passed, group.resumedOn),
      retained: retained ? retainedSentence(group.retainedUntil, view.passed) : null,
      blockers: retained ? blockersSentence(group.orderBlockers) : null,
      retainedMessage: group.retainedMessage,
      payerBlockers: group.payerBlockers.map((blocker) => blocker.message),
      issuable: view.passed && retained && group.toPointCount === 0,
      rows: group.orders.map((order) => this.rowOf(order)),
    };
  }

  private rowOf(order: PointageOrderView): OrderRow {
    return {
      order,
      orderId: order.orderId,
      received: order.receivedOn === null ? '—' : day(order.receivedOn),
      settled: order.settledOn === null ? 'pas soldé' : day(order.settledOn),
      total: euros(order.totalCents),
      gaps: order.gaps.map((gap) => POINTAGE_GAP_LABELS[gap]),
      pointed: order.pointage === null ? null : pointedSentence(order.pointage, this.myStaffId()),
      selectable: this.canWrite() && order.pointage === null && order.gaps.length === 0,
      cancellable:
        this.canWrite() && order.pointage === null && !order.gaps.includes('proposal_pending'),
    };
  }
}
