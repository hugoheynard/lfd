import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { CollectionProcedureMode, LegalEntityView } from '@lfd/contracts';
import type {
  CollectionBatchView,
  CollectionPreviewView,
  CollectionProcedureStepKeyView,
  CollectionProcedureView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldTabPanelComponent,
  FoldTabsComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { CollectionBatchGestures } from '../collection-batch-gestures';
import { CollectionBatchesService } from '../collection-batches.service';
import { isDeadBatch } from '../collection-batch-steps';
import { longDay } from '../collection-month-wording';
import { CollectionProcedureService } from '../collection-procedure.service';
import { AccountBankExportCard } from '../entites-juridiques/detail/account-bank-export-card/account-bank-export-card';
import { MandateBankExportCard } from '../entites-juridiques/detail/mandate-bank-export-card/mandate-bank-export-card';
import { LegalEntitiesService } from '../legal-entities.service';
import { MonthlyInvoicesService } from '../monthly-invoices.service';
import { NotifyService } from '../../notify.service';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { issuedInvoicesSentence } from './issued-invoices-sentence';
import { excludedRows, type ExcludedRow } from './excluded-row';
import { ExcludedOrders } from './excluded-orders/excluded-orders';
import { MonthPreview } from './month-preview/month-preview';
import type { PendingBatchGesture } from './pending-batch/pending-batch';
import { ProcedureInvoicesStep } from './procedure-invoices-step/procedure-invoices-step';
import {
  ProcedureConfirmPanel,
  type ProcedureConfirmData,
} from './procedure-confirm-panel/procedure-confirm-panel';
import { SimplifiedProcedure } from './simplified-procedure/simplified-procedure';
import { SettlePanel } from './settle-panel/settle-panel';
import {
  ProcedureFileStep,
  type OtherBatchGesture,
} from './procedure-file-step/procedure-file-step';
import { ProcedureReturnsStep } from './procedure-returns-step/procedure-returns-step';
import { CLOSURES_ROUTE, PROCEDURE_LIST_ROUTE } from './procedure-list-wording';
import { ProcedureMemory, type RememberedDetail } from './procedure-memory';
import { PROCEDURE_TAB_PARAM, requestedTab } from './procedure-tab-param';
import {
  LOCK_REASONS,
  STEP_ORDER,
  followedHeadline,
  pageTitle,
  isPooled,
  pooledSentence,
  procedureTabs,
} from './procedure-wording';

const MODE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'complete', label: 'Complète' },
  { value: 'simplified', label: 'Simplifiée' },
];

/** Ce que le choix change pour toute l'équipe, dit avant de l'enregistrer. */
const MODE_CONFIRMATIONS: Readonly<Record<CollectionProcedureMode, ProcedureConfirmData>> = {
  simplified: {
    title: 'Passer à la procédure simplifiée',
    subtitle: 'Pour toute l’équipe',
    lines: [
      'Un cycle tient sur une page : émettre, télécharger, déposer le retour de la banque.',
      'Télécharger le fichier le marque envoyé.',
      'Les imports de comptes et de mandats, la signature et les contrôles quotidiens ne sont plus demandés.',
    ],
    warning: null,
    attestation: null,
    confirmLabel: 'Passer en simplifiée',
    danger: false,
  },
  complete: {
    title: 'Reprendre la procédure complète',
    subtitle: 'Pour toute l’équipe',
    lines: ['Les cinq onglets reviennent, avec leurs contrôles. Aucun lot ne change.'],
    warning: null,
    attestation: null,
    confirmLabel: 'Reprendre la complète',
    danger: false,
  },
};

/**
 * **Comptabilité › Procédure de prélèvement** (plan
 * `documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md`,
 * lot P2) — la procédure écrite (`procedure-de-prelevement.md`), rendue
 * suivable en cinq onglets : comptes, mandats, factures, fichier, retours.
 * « Factures » (2026-10-24) a repris de « Prélèvement du mois », retiré le
 * même jour, les factures de la période et l'émission — une liste des
 * commandes de la période, un statut chacune ; l'aperçu du lot à venir et
 * les commandes écartées du lot sont dans « Fichier ».
 *
 * Le DÉTAIL d'une procédure (§ 11, Hugo 2026-10-23) : on y arrive depuis la
 * table de toutes les procédures, et « ← Toutes les procédures » y ramène.
 *
 * ## La mémoire est lue, pas tenue
 *
 * L'état des onglets vient du serveur à chaque lecture (S1) ; rien n'est
 * stocké, et l'onglet n'est pas dans l'adresse — un lien vers un onglet
 * verrouillé ouvrirait un mensonge. Seuls la procédure (`:id`, entité ×
 * clôture) et le lot (`lot`, celui d'une ancienne adresse) y sont. Le détail
 * ne montre que SA procédure : la liste des lots ouverts et « Suivre » ont
 * été retirés le 2026-10-23 — la table des procédures fait ce choix. Après chaque geste d'une carte
 * (`changed`) ou d'un lot, l'état est relu ; l'onglet ouvert ne change qu'à
 * l'arrivée.
 *
 * ## Complète ou simplifiée
 *
 * Le choix se fait ici et vaut pour la société (`procedure-simplifiee.md`) : la
 * simplifiée remplace les onglets par une page. L'état lu est le même.
 *
 * Un onglet verrouillé reste sélectionnable et dit pourquoi (Q6, option A).
 */
@Component({
  selector: 'app-procedure-de-prelevement-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AccountBankExportCard,
    ExcludedOrders,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    FoldViewToggleComponent,
    MandateBankExportCard,
    MonthPreview,
    ProcedureFileStep,
    ProcedureInvoicesStep,
    ProcedureReturnsStep,
    SimplifiedProcedure,
  ],
  providers: [CollectionBatchGestures],
  templateUrl: './procedure-de-prelevement-page.html',
  styleUrl: './procedure-de-prelevement-page.scss',
})
export class ProcedureDePrelevementPage {
  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly procedureApi = inject(CollectionProcedureService);
  private readonly memory = inject(ProcedureMemory);
  private readonly batchesApi = inject(CollectionBatchesService);
  private readonly permissions = inject(PermissionsStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly invoicesApi = inject(MonthlyInvoicesService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gestures = inject(CollectionBatchGestures);
  /** Les intentions de « Envoyer aux clients », une par clôture. */
  private readonly noticeIntents = new GestureIntents();

  protected readonly listRoute = CLOSURES_ROUTE;
  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  /** La procédure de l'adresse (entité × clôture) — l'identifiant que la table donne. */
  private readonly procedureId = signal(this.route.snapshot.paramMap.get('id') ?? '');
  /** Le lot de l'adresse ; `null` = celui que le serveur choisit (§ 4.3). */
  private readonly lot = signal<string | null>(this.route.snapshot.queryParamMap.get('lot'));
  protected readonly view = signal<CollectionProcedureView | null>(null);
  protected readonly batches = signal<readonly CollectionBatchView[]>([]);
  /** Les bons écartés à la dernière préparation — l'onglet « Factures » les montre. */
  protected readonly exclusions = signal<readonly ExcludedRow[]>([]);
  /** L'aperçu du lot à venir, lu seulement sans lot suivi ; son échec ne coûte que sa carte. */
  protected readonly preview = signal<CollectionPreviewView | null>(null);
  protected readonly previewError = signal<string | null>(null);
  protected readonly previewLoading = signal(false);
  /** Le rang de la dernière lecture de l'aperçu. */
  private previewReading = 0;
  protected readonly tab = signal<CollectionProcedureStepKeyView>('accounts');
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  /** La copie de la dernière ouverture est à l'écran : aucun geste avant la relecture. */
  protected readonly stale = signal(false);
  /** Le rang de la dernière lecture de l'état. */
  private reading = 0;

  protected readonly canWrite = computed(
    () => !this.stale() && this.permissions.can('b2b_accounting:write'),
  );
  protected readonly entityId = computed(() => this.view()?.legalEntityId ?? null);
  protected readonly entity = computed(
    () => this.entities().find((entity) => entity.id === this.entityId()) ?? null,
  );
  protected readonly modeOptions = MODE_OPTIONS;
  protected readonly mode = computed<CollectionProcedureMode>(
    () => this.entity()?.collectionProcedureMode ?? 'complete',
  );
  /** Ce que le sélecteur montre : il bascule au clic, et revient si le choix n'est pas enregistré. */
  protected readonly shownMode = linkedSignal<string>(() => this.mode());
  /** Relit, et rend l'état frais à la page simplifiée. */
  protected readonly refreshed = async (): Promise<CollectionProcedureView> => {
    await this.refresh();
    const view = this.view();
    if (view === null) throw new Error('La procédure de prélèvement est illisible.');
    return view;
  };
  protected readonly title = computed(() => pageTitle(this.view()));
  protected readonly tabs = computed(() => {
    const view = this.view();
    return view === null ? [] : procedureTabs(view);
  });
  /**
   * Les AUTRES lots de la procédure (l'autre schéma, ou le lot préparé de
   * nouveau après une annulation) : l'onglet 3 les montre tous, sans
   * « suivre » (2026-10-23).
   */
  protected readonly otherBatches = computed(() => {
    const view = this.view();
    const ids = new Set((view?.procedureBatches ?? []).map((batch) => batch.id));
    return this.batches().filter(
      (batch) => ids.has(batch.id) && batch.id !== view?.followed?.id && !isDeadBatch(batch),
    );
  });
  /** Le lot suivi, tel que la lecture des lots le rend — pour réutiliser ses cartes. */
  protected readonly followedBatch = computed(
    () => this.batches().find((batch) => batch.id === this.view()?.followed?.id) ?? null,
  );
  protected readonly stepState = computed(() => this.view()?.[this.tab()].state ?? 'locked');
  protected readonly lockReason = computed(() => LOCK_REASONS[this.tab()] ?? null);
  protected readonly hasNext = computed(
    () => STEP_ORDER.indexOf(this.tab()) < STEP_ORDER.length - 1,
  );

  protected readonly headline = followedHeadline;
  protected readonly longDay = longDay;
  protected readonly pooled = isPooled;
  protected readonly pooledSentence = pooledSentence;

  constructor() {
    void this.load();
  }

  /** Les entités, puis l'état ; l'onglet ouvert est celui de `?onglet=`, sinon le premier qui attend un geste. */
  protected async load(): Promise<void> {
    const known = this.memory.details.recall(this.memoryKey());
    this.loadError.set(null);
    this.loading.set(known === null);
    if (known !== null) {
      this.show(known);
      this.openTab();
      this.stale.set(true);
      this.previewLoading.set(known.view.followed === null);
    }
    try {
      // Ensemble : aucune des deux lectures n'attend l'autre.
      await this.readAndShow(() => this.entitiesApi.list());
      if (known === null) this.openTab();
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'La procédure de prélèvement est illisible.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** Relit l'état et les lots sans changer d'onglet — après chaque geste. */
  protected async refresh(): Promise<void> {
    await this.readAndShow(() => Promise.resolve(this.entities()));
  }

  private async readAndShow(
    readEntities: () => Promise<readonly LegalEntityView[]>,
  ): Promise<void> {
    const reading = ++this.reading;
    const fresh = await this.memory.details.read(this.memoryKey(), async () => {
      const [entities, state] = await Promise.all([readEntities(), this.readState()]);
      return { entities, ...state };
    });
    // Une lecture partie depuis (un geste) fait foi.
    if (reading !== this.reading) return;
    this.show(fresh);
    this.stale.set(false);
    // Sans l'attendre : l'aperçu est long et n'occupe qu'un onglet.
    void this.loadPreview(fresh.view);
  }

  private async readState(): Promise<Pick<RememberedDetail, 'view' | 'cycle'>> {
    const view = await this.procedureApi.read({ procedureId: this.procedureId() }, this.lot());
    return { view, cycle: await this.batchesApi.cycle(view.legalEntityId) };
  }

  private show({ entities, view, cycle }: RememberedDetail): void {
    this.entities.set(entities);
    this.view.set(view);
    this.batches.set(cycle.batches);
    this.exclusions.set(excludedRows(cycle.exclusions, cycle.invoiceExclusions));
  }

  private openTab(): void {
    const asked = requestedTab(this.route.snapshot.queryParamMap.get(PROCEDURE_TAB_PARAM));
    this.tab.set(asked ?? this.view()?.arrivalStep ?? 'accounts');
  }

  private memoryKey(): string {
    return `${this.procedureId()}|${this.lot() ?? ''}`;
  }

  /** L'aperçu de ce que le prochain lot prélèverait — avant préparation seulement. */
  private async loadPreview(view: CollectionProcedureView): Promise<void> {
    const reading = ++this.previewReading;
    this.previewError.set(null);
    this.preview.set(null);
    this.previewLoading.set(view.followed === null);
    if (view.followed !== null) {
      return;
    }
    let preview: CollectionPreviewView | null = null;
    let error: string | null = null;
    try {
      preview = await this.batchesApi.preview(view.legalEntityId);
    } catch (caught) {
      error = httpErrorMessage(caught, 'L’aperçu du lot est illisible.');
    }
    // Une relecture partie depuis fait foi : celle-ci dit un état dépassé.
    if (reading === this.previewReading) {
      this.preview.set(preview);
      this.previewError.set(error);
      this.previewLoading.set(false);
    }
  }

  /** Le choix de la procédure, confirmé, puis tout relu. Le refus s'affiche au même endroit. */
  protected async chooseMode(value: string): Promise<void> {
    const entityId = this.entityId();
    const mode: CollectionProcedureMode = value === 'simplified' ? 'simplified' : 'complete';
    this.shownMode.set(mode);
    if (entityId === null || mode === this.mode()) return;
    const answer = await this.panels.open<ProcedureConfirmData, boolean>(ProcedureConfirmPanel, {
      data: MODE_CONFIRMATIONS[mode],
      width: 'md',
    }).closed;
    if (answer === true) {
      await this.gestures.run(
        'mode',
        () => this.entitiesApi.setCollectionProcedure(entityId, mode),
        () => this.load(),
      );
    }
    this.shownMode.set(this.mode());
  }

  /** « Émettre les factures de … » — rejouable ; le compte rendu dit ce qui est parti. */
  protected async issueInvoices(periodClosesAt: string): Promise<void> {
    const entityId = this.entityId();
    if (entityId !== null) {
      await this.gestures.run(
        'invoices',
        async () => {
          const report = await this.invoicesApi.issue({ legalEntityId: entityId, periodClosesAt });
          this.notify.success(issuedInvoicesSentence(report, periodClosesAt));
        },
        () => this.refresh(),
      );
    }
  }

  /**
   * « Envoyer N factures aux clients » (§ 14.5) : une clé d'intention par
   * clôture, gardée jusqu'au succès — un double clic n'envoie rien deux fois,
   * un clic après succès redemande (une demande perdue se redemande).
   */
  protected async sendInvoiceNotices(periodClosesAt: string): Promise<void> {
    const entityId = this.entityId();
    if (entityId !== null) {
      await this.gestures.run(
        'invoices',
        async () => {
          await sentOnce(this.noticeIntents, `${entityId}@${periodClosesAt}`, (intentKey) =>
            this.procedureApi.sendInvoiceNotices(entityId, periodClosesAt, intentKey),
          );
          this.notify.success('L’envoi des factures aux clients est demandé.');
        },
        () => this.refresh(),
      );
    }
  }

  /** « Réglée autrement » sur un bon ou une facture écartés : le panneau, puis l'état relu. */
  protected async settle(row: ExcludedRow): Promise<void> {
    const done = await this.panels.open<ExcludedRow, boolean>(SettlePanel, {
      data: row,
      width: 'md',
    }).closed;
    if (done === true) {
      await this.onCardChanged();
    }
  }

  /** Revenir au lot que la règle choisit pour cette procédure. */
  protected async followDefault(): Promise<void> {
    await this.pin(this.procedureId(), null);
    await this.load();
  }

  /** Une clôture manquée renvoie à la dernière, dont le lot la reprend. */
  protected async openLatest(procedureId: string): Promise<void> {
    await this.pin(procedureId, null);
    await this.load();
  }

  protected async prepare(): Promise<void> {
    const entityId = this.entityId();
    if (entityId !== null) {
      await this.gestures.prepare(
        entityId,
        this.view()?.toPrepare?.periodLabel ?? '',
        'Aucun lot préparé : les bons écartés sont listés dans l’onglet « Factures ».',
        () => this.refresh(),
      );
    }
  }

  protected async onGesture(gesture: PendingBatchGesture): Promise<void> {
    const batch = this.followedBatch();
    if (batch !== null) {
      await this.gestures.onGesture(batch, gesture, () => this.refresh());
    }
  }

  /** Un geste sur un autre lot de la procédure. */
  protected async onOtherGesture(event: OtherBatchGesture): Promise<void> {
    const batch = this.batches().find((candidate) => candidate.id === event.batchId);
    if (batch !== undefined) {
      await this.gestures.onGesture(batch, event.gesture, () => this.refresh());
    }
  }

  /** Un geste d'une carte : l'état est relu, l'onglet reste. */
  protected async onCardChanged(): Promise<void> {
    try {
      await this.refresh();
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'La procédure de prélèvement est illisible.'));
    }
  }

  protected next(): void {
    const following = STEP_ORDER[STEP_ORDER.indexOf(this.tab()) + 1];
    if (following !== undefined) {
      this.tab.set(following);
    }
  }

  protected goTo(key: CollectionProcedureStepKeyView): void {
    this.tab.set(key);
  }

  private async pin(procedureId: string, batchId: string | null): Promise<void> {
    this.procedureId.set(procedureId);
    this.lot.set(batchId);
    await this.router.navigate([PROCEDURE_LIST_ROUTE, procedureId], {
      queryParams: batchId === null ? {} : { lot: batchId },
      replaceUrl: true,
    });
  }
}
