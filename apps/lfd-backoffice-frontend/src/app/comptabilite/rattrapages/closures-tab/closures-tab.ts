import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CompanyCell } from '../../../shared/company-cell/company-cell';
import { addDays, type LegalEntityView } from '@lfd/contracts';
import {
  POINTAGE_MAX_CLOSURES,
  POINTAGE_NOTE_MAX,
  type PointageClosureGroupView,
  type PointageClosuresView,
  type PointageClosureView,
  type PointageHoldView,
  type PointageOfferedOrderView,
  type PointageOrderView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldChoiceRowComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLinkComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  FoldTextareaComponent,
  type FoldChoiceOption,
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import {
  gestureConfirmation,
  type GestureOutcome,
} from '../../../commandes/rattrapages/gesture-outcome';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { day, euros } from '../../invoice-dossier-format';
import { matchesClient } from '../client-search';
import { LegalEntitiesService } from '../../legal-entities.service';
import {
  closuresWindow,
  closureTitle,
  countOf,
  draftMarksOf,
  holdSentence,
  POINTAGE_GAP_LABELS,
  modesLabel,
  periodLabel,
  retainedSentence,
  settlementLine,
  toPointSentence,
  blockersSentence,
  issueOutcomeFor,
  verdictBadge,
  type VerdictBadge,
} from '../../pointage-wording';
import { MonthlyInvoicesService } from '../../monthly-invoices.service';
import type { KeptOrderChoice } from '../../../commandes/rattrapages/observed-cancellation-dialog/observed-cancellation-dialog';
import { OfferedOrdersSection } from '../offered-orders-section/offered-orders-section';
import { OrderAdjustmentGestures } from '../../../commandes/rattrapages/order-adjustment-gestures/order-adjustment-gestures';
import { dayTitle, PointageCalendar } from '../pointage-calendar/pointage-calendar';
import { FourEyesCard } from '../four-eyes-card/four-eyes-card';
import { PointageHoldCard } from '../pointage-hold-card/pointage-hold-card';
import { openOrderSheet } from '../../../commandes/rattrapages/order-sheet-panel/open-order-sheet';

/** La vue du pointage : par date (par défaut) ou par clôture. */
export type PointageMode = 'date' | 'closure';

/** Un bon sous la ligne de sa facture. */
interface OrderLine {
  readonly order: PointageOrderView;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly received: string;
  readonly settled: string;
  readonly total: string;
  readonly gaps: readonly string[];
  /** Une marque par geste qui a un brouillon sur ce bon : « Brouillon : livré corrigé »… */
  readonly draftMarks: readonly string[];
  /** `pointed`, `to_point` (la facture l'attend), ou `free` (pas tenu d'être pointé). */
  readonly pointage: 'pointed' | 'to_point' | 'free';
  /** Pas encore pointé, et sans écart : un bon qui porte un écart ne se pointe pas. */
  readonly pointable: boolean;
}

const ORDER_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'received', label: 'Reçu le' },
  { key: 'order', label: 'Bon' },
  { key: 'settled', label: 'Soldé le' },
  { key: 'total', label: 'Total TTC', numeric: true },
  { key: 'gaps', label: 'Écarts' },
  { key: 'pointage', label: 'Pointage' },
  { key: 'actions', label: 'Rattrapages' },
];

/** L'enseigne ou la raison sociale contient la recherche. */
function rowMatches(row: GroupRow, query: string): boolean {
  return matchesClient(query, [row.group.payerTradeName ?? null, row.group.payerName]);
}

/** Les bons d'une société sous la ligne de sa facture. */
interface OrderSection {
  readonly key: string;
  /** `null` : les bons du payeur lui-même, sans sous-titre. */
  readonly site: { readonly tradeName: string | null; readonly legalName: string } | null;
  readonly lines: readonly OrderLine[];
}

/** Le payeur d'abord, puis chaque sous-compte, dans l'ordre de leur premier bon. */
function sectionsOf(lines: readonly OrderLine[]): readonly OrderSection[] {
  const sections = new Map<string, { site: OrderSection['site']; lines: OrderLine[] }>();
  for (const line of lines) {
    const site = line.order.site ?? null;
    const key = site === null ? '' : line.order.companyId;
    const section = sections.get(key) ?? { site, lines: [] };
    section.lines.push(line);
    sections.set(key, section);
  }
  return [...sections.entries()]
    .sort(([left], [right]) => (left === '' ? -1 : right === '' ? 1 : 0))
    .map(([key, section]) => ({ key, site: section.site, lines: section.lines }));
}

/** Par date de réception, les bons sans date en dernier, puis par numéro. */
function orderLinesOf(orders: readonly PointageOrderView[]): readonly OrderLine[] {
  return [...orders]
    .sort(
      (a, b) =>
        (a.receivedOn ?? '9999').localeCompare(b.receivedOn ?? '9999') ||
        a.orderNumber.localeCompare(b.orderNumber),
    )
    .map((order) => ({
      order,
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      received: order.receivedOn === null ? '—' : day(order.receivedOn),
      settled: order.settledOn === null ? 'pas soldé' : day(order.settledOn),
      total: euros(order.totalCents),
      gaps: order.gaps.map((gap) => POINTAGE_GAP_LABELS[gap]),
      draftMarks: draftMarksOf(order.draftGestures),
      pointage: order.pointage !== null ? 'pointed' : order.heldForPointage ? 'to_point' : 'free',
      pointable: order.pointage === null && order.gaps.length === 0,
    }));
}

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'payer', label: 'Client' },
  { key: 'period', label: 'Période' },
  { key: 'orders', label: 'Bons', numeric: true },
  { key: 'toPoint', label: 'À pointer', numeric: true },
  { key: 'verdict', label: 'Facture' },
];

/** Une facture telle que la table l'écrit : le gabarit n'indexe rien. */
interface GroupRow {
  readonly key: string;
  readonly group: PointageClosureGroupView;
  readonly qualifier: string | null;
  /** Les bons de la facture, par date de réception, montrés sous la ligne. */
  readonly orders: readonly OrderLine[];
  /**
   * Les mêmes bons, rangés : ceux du payeur d'abord, puis une section par
   * sous-compte dont la facture part chez lui.
   */
  readonly sections: readonly OrderSection[];
  readonly period: string;
  readonly badge: VerdictBadge;
  /** La phrase rouge d'une facture retenue, sous sa ligne ; `null` sinon. */
  readonly retained: string | null;
  /** Ce qui, sur les bons, la retient ; `null` sinon. */
  readonly blockers: string | null;
  /** Une facture retenue à une clôture passée, tout pointé : elle peut s'émettre. */
  readonly issuable: boolean;
  /** L'instant de la clôture, pour émettre sa facture. */
  readonly closesAt: string;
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
  /** Les offertes de la clôture, sous leur client : ni facturées, ni pointées (§ 2.6). */
  readonly offered: readonly PointageOfferedOrderView[];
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
    FoldLinkComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldChoiceRowComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldTextareaComponent,
    FoldLoadingStateComponent,
    OfferedOrdersSection,
    OrderAdjustmentGestures,
    PointageCalendar,
    FourEyesCard,
    PointageHoldCard,
    CompanyCell,
  ],
  templateUrl: './closures-tab.html',
  styleUrl: './closures-tab.scss',
})
export class ClosuresTab {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly invoices = inject(MonthlyInvoicesService);
  /** Émettre une facture retenue demande d'écrire en Comptabilité. */
  protected readonly canIssue = computed(() => this.permissions.can('b2b_accounting:write'));
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);

  /** Le client cherché, posé par la page au-dessus des onglets. */
  readonly search = input('');

  /**
   * La vue : `date` (par défaut), les clôtures réduites aux bons reçus le
   * jour ouvert, à côté du mini calendrier ; `closure`, les clôtures de la
   * fenêtre. La page la garde dans l'adresse.
   */
  readonly mode = input<PointageMode>('date');
  readonly modeChange = output<PointageMode>();
  /** Le jour ouvert de la vue par date, `AAAA-MM-JJ`. */
  readonly day = input(parisToday());
  /** Un jour choisi au calendrier ou par les flèches : la page l'écrit dans l'adresse. */
  readonly dayChange = output<string>();
  protected readonly modes: readonly FoldChoiceOption[] = [
    { key: 'date', label: 'Par date' },
    { key: 'closure', label: 'Par clôture' },
  ];
  protected readonly today = parisToday();
  protected readonly dayTitle = computed(() => dayTitle(this.day()));

  protected onMode(key: string): void {
    if (key === 'date' || key === 'closure') {
      this.modeChange.emit(key);
    }
  }

  protected stepDay(days: number): void {
    this.dayChange.emit(addDays(this.day(), days));
  }
  /** Monte à chaque lecture du jour : le calendrier se relit avec. */
  protected readonly version = signal(0);

  private readonly intents = new GestureIntents();

  /** Pointer et dépointer sous la ligne, comme dans le panneau du client. */
  protected readonly canPoint = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );
  protected readonly noteMax = POINTAGE_NOTE_MAX;
  /**
   * La note du pointage, par facture (la clé de sa ligne) : ouverte par
   * « Ajouter une note au pointage », gardée avec le pointage de ses bons.
   */
  protected readonly notes = signal<ReadonlyMap<string, string>>(new Map());

  protected noteOf(row: GroupRow): string | null {
    return this.notes().get(row.key) ?? null;
  }

  protected openNote(row: GroupRow): void {
    this.notes.update((notes) => new Map(notes).set(row.key, notes.get(row.key) ?? ''));
  }

  protected setNote(row: GroupRow, text: string): void {
    this.notes.update((notes) => new Map(notes).set(row.key, text));
  }

  protected closeNote(row: GroupRow): void {
    this.notes.update((notes) => {
      const next = new Map(notes);
      next.delete(row.key);
      return next;
    });
  }

  /** Le geste en vol — un bon ou une facture entière ; ses boutons patientent. */
  protected readonly busy = signal<string | null>(null);

  /** Qui peut changer le réglage le voit au pied de la liste ; les autres en lisent la phrase. */
  protected readonly canChangeHold = computed(() => this.permissions.can('b2b_accounting:write'));

  protected readonly columns = COLUMNS;
  protected readonly maxClosures = POINTAGE_MAX_CLOSURES;
  protected readonly rowKey = (row: GroupRow): string => row.key;
  protected readonly hasNote = (row: GroupRow): boolean =>
    row.retained !== null || row.group.payerBlockers.length > 0;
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
    const query = this.search();
    const cards = shownClosures(view.closures).map((closure) => cardOf(closure));
    if (query.trim() === '') {
      return cards;
    }
    // Une clôture sans client qui réponde ne s'affiche pas : la recherche est faite pour retrouver.
    return cards
      .map((card) => ({
        ...card,
        rows: card.rows.filter((row) => rowMatches(row, query)),
        offered: card.offered.filter((order) =>
          matchesClient(query, [order.payerTradeName, order.payerName]),
        ),
      }))
      .filter((card) => card.rows.length > 0 || card.offered.length > 0);
  });

  protected readonly truncated = computed(() => this.view()?.truncated === true);

  constructor() {
    let started = false;
    effect(() => {
      this.mode();
      this.day();
      untracked(() => {
        if (started) {
          void this.load();
        } else {
          started = true;
          void this.start();
        }
      });
    });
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

  private readonly sheetPanels = inject(FoldPanelHostService);

  /**
   * Le numéro : la fiche dans un panneau, le pointage reste derrière ; un
   * geste fait dans la fiche se relit à la fermeture
   * (`plan-rattrapages-dans-commandes.md`, lot R4).
   */
  protected async openOrder(orderId: string): Promise<void> {
    await openOrderSheet(this.sheetPanels, orderId);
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
    const day = this.day();
    try {
      if (this.mode() === 'closure') {
        const { from, to } = closuresWindow(parisToday());
        this.view.set(await this.api.closures(entityId, from, to));
      } else {
        this.view.set(await this.api.pointageDay(entityId, day));
        this.version.update((version) => version + 1);
      }
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les clôtures sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** Les bons d'une facture qu'on peut encore pointer. */
  protected pointableOf(row: GroupRow): readonly OrderLine[] {
    return row.orders.filter((order) => order.pointable);
  }

  /**
   * « Pointer » sous la ligne : un bon, ou tous ceux qui se pointent dans la
   * facture. Sans note — la note se pose dans le panneau. La clé suit le
   * contenu du geste, comme dans le panneau.
   */
  protected async point(
    row: GroupRow,
    orders: readonly OrderLine[],
    busyKey: string,
  ): Promise<void> {
    const { group, closesAt } = row;
    const orderIds = orders.map((order) => order.orderId).sort();
    const note = (this.noteOf(row) ?? '').trim();
    if (
      !this.canPoint() ||
      orderIds.length === 0 ||
      this.busy() !== null ||
      note.length > POINTAGE_NOTE_MAX
    ) {
      return;
    }
    const subject = `point:${group.payerCompanyId}:${closesAt}:${orderIds.join(',')}:${note}`;
    await this.gesture(
      busyKey,
      async () => {
        await this.api.pointOrders(
          closesAt,
          group.payerCompanyId,
          { orderIds, note },
          this.intents.keyFor(subject),
        );
        this.intents.done(subject);
        this.closeNote(row);
        this.notify.success(`${countOf(orderIds.length, 'bon pointé', 'bons pointés')}.`);
      },
      'Les bons n’ont pas pu être pointés.',
    );
  }

  /** « Dépointer » un bon : il redevient « à pointer ». */
  protected async retract(order: OrderLine): Promise<void> {
    if (!this.canPoint() || this.busy() !== null) {
      return;
    }
    const subject = `retract:${order.orderId}`;
    await this.gesture(
      order.orderId,
      async () => {
        await this.api.retractPointage(order.orderId, this.intents.keyFor(subject));
        this.intents.done(subject);
        this.notify.success(`Le bon ${order.orderNumber} est de nouveau à pointer.`);
      },
      'Le bon n’a pas pu être dépointé.',
    );
  }

  /** Un geste, puis la liste relue ; un refus se dit tel que le serveur le rédige. */
  private async gesture(key: string, run: () => Promise<void>, fallback: string): Promise<void> {
    this.busy.set(key);
    try {
      await run();
      await this.load();
    } catch (caught) {
      this.notify.error(caught, fallback);
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * Les bons du client dans cette clôture, tous groupes confondus : la
   * commande gardée d'un doublon se choisit parmi eux.
   */
  protected siblingsOf(card: ClosureCard, payerCompanyId: string): readonly KeptOrderChoice[] {
    return card.rows
      .filter((row) => row.group.payerCompanyId === payerCompanyId)
      .flatMap((row) => row.orders)
      .map((line) => ({
        orderId: line.orderId,
        label: `${line.orderNumber} — livré le ${line.received} — ${line.total}`,
      }));
  }

  /** Un rattrapage est proposé : il se dit, et le bon porte désormais son écart. */
  protected async onProposed(outcome: GestureOutcome): Promise<void> {
    this.notify.success(gestureConfirmation(outcome));
    await this.load();
  }

  /**
   * « Émettre la facture de cette clôture » : la route de la facture émet la
   * clôture entière ; seul ce qu'elle a fait pour ce client est dit.
   */
  protected async issue(row: GroupRow): Promise<void> {
    const entityId = this.entityId();
    if (!this.canIssue() || entityId === null || this.busy() !== null) {
      return;
    }
    await this.gesture(
      row.key,
      async () => {
        const report = await this.invoices.issue({
          legalEntityId: entityId,
          periodClosesAt: row.closesAt,
        });
        const outcome = issueOutcomeFor(report, row.group.payerCompanyId);
        if (outcome.issued) {
          this.notify.success(outcome.text);
        } else {
          this.notify.refused(new Error(outcome.text), outcome.text);
        }
      },
      'La facture n’a pas pu être émise.',
    );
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
    .filter(
      (closure) =>
        !closure.passed || closure.groups.length > 0 || (closure.offered?.length ?? 0) > 0,
    )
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
    offered: closure.offered ?? [],
    rows: closure.groups.map((group, index) => ({
      key: `${group.payerCompanyId}|${group.mandateReference ?? ''}|${group.budgetCommitmentNumber ?? ''}|${String(index)}`,
      group,
      qualifier: settlementLine(group),
      orders: orderLinesOf(group.orders ?? []),
      sections: sectionsOf(orderLinesOf(group.orders ?? [])),
      period: periodLabel(group.periodStartsAt, closure.closesAt),
      badge: verdictBadge(group.verdict, closure.passed, group.resumedOn),
      retained:
        group.verdict === 'retained' ? retainedSentence(group.retainedUntil, closure.passed) : null,
      blockers: group.verdict === 'retained' ? blockersSentence(group.orderBlockers) : null,
      issuable: closure.passed && group.verdict === 'retained' && group.toPointCount === 0,
      closesAt: closure.closesAt,
    })),
  };
}
