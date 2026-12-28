import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { LegalEntityView } from '@lfd/contracts';
import type {
  BillingRhythmPeriodView,
  BillingRhythmsCalendarView,
  PointageClosuresView,
  UnconfirmedDeliveryView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldViewToggleComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { BillingRhythmsService } from '../../../comptabilite/billing-rhythms.service';
import { day } from '../../../comptabilite/invoice-dossier-format';
import { LegalEntitiesService } from '../../../comptabilite/legal-entities.service';
import { InHouseTab } from '../../../comptabilite/rattrapages/in-house-tab/in-house-tab';
import { parisToday } from '../../../shared/paris-today';
import { ClosingInvoices } from '../closing-invoices/closing-invoices';
import { MissingHandovers } from '../missing-handovers/missing-handovers';
import { missingHandovers, searchMissing } from '../missing-handovers/missing-handovers.logic';
import {
  closingCycles,
  closingWindow,
  cycleFigures,
  cycleLabel,
  cycleMonth,
  cycleSentence,
} from '../closing-cycles';

/** Le volet des restaurants maison, dans l'adresse (`?volet=restaurants`). */
const PANE_PARAM = 'volet';
const RESTAURANTS = 'restaurants';

/**
 * **Commandes › À pointer** — le pointage, rangé par les factures du
 * prochain cycle de prélèvement (décidé par Hugo le 2026-12-15) : leur montant,
 * ce qui reste à pointer et ce qui bloque. Les cycles passés dont une facture
 * est retenue se choisissent à côté. Nos restaurants, sans facture, ont leur
 * volet. Dessous, les bons que personne n'a constatés : ils manqueraient aux
 * factures sans que rien ne le dise.
 *
 * Les montants sont ceux que l'émission calculerait maintenant : ils bougent
 * tant que des commandes du cycle restent à remettre.
 */
@Component({
  selector: 'app-to-close-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ClosingInvoices,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldViewToggleComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    InHouseTab,
    MissingHandovers,
    RouterLink,
  ],
  templateUrl: './to-close-view.html',
  styleUrl: './to-close-view.scss',
})
export class ToCloseView {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly rhythmsApi = inject(BillingRhythmsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** Le client cherché dans le bandeau de la liste. */
  readonly search = input('');

  protected readonly panes: readonly FoldViewToggleOption[] = [
    { value: 'invoices', label: 'Factures' },
    { value: RESTAURANTS, label: 'Nos restaurants' },
  ];
  protected readonly pane = signal(
    this.route.snapshot.queryParamMap.get(PANE_PARAM) === RESTAURANTS ? RESTAURANTS : 'invoices',
  );

  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  protected readonly entityId = signal<string | null>(null);
  protected readonly view = signal<PointageClosuresView | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly unconfirmed = signal<readonly UnconfirmedDeliveryView[]>([]);
  /** Leur lecture a échoué : on le dit, une liste vide passerait pour « rien ne manque ». */
  protected readonly missingError = signal<string | null>(null);
  protected readonly missing = computed(() =>
    searchMissing(
      missingHandovers(this.unconfirmed(), this.view()?.closures ?? [], parisToday()),
      this.search(),
    ),
  );
  private readonly chosen = signal<string | null>(null);
  /** Les dates de prélèvement ; leur absence coûte la date, pas les factures. */
  private readonly calendar = signal<BillingRhythmsCalendarView | null>(null);

  protected readonly entityOptions = computed(() =>
    this.entities().map((entity) => ({ value: entity.id, label: entity.name })),
  );
  private readonly cycles = computed(() => closingCycles(this.view()?.closures ?? []));
  protected readonly cycle = computed(
    () =>
      this.cycles().find((cycle) => cycle.closesAt === this.chosen()) ?? this.cycles()[0] ?? null,
  );
  protected readonly cycleOptions = computed<readonly FoldViewToggleOption[]>(() =>
    this.cycles().map((cycle, index) => ({
      value: cycle.closesAt,
      label: cycleLabel(cycle, index === 0),
    })),
  );
  protected readonly sentence = computed(() => {
    const cycle = this.cycle();
    return cycle === null ? '' : cycleSentence(cycle);
  });
  protected readonly figures = computed(() => {
    const cycle = this.cycle();
    return cycle === null ? null : cycleFigures(cycle);
  });
  /** La procédure de prélèvement de ce cycle, si son calendrier est lu. */
  protected readonly procedure = computed<BillingRhythmPeriodView | null>(() => {
    const closesAt = this.cycle()?.closesAt;
    return (
      this.calendar()
        ?.rhythms.flatMap((rhythm) => rhythm.periods)
        .find((period) => period.closesAt === closesAt) ?? null
    );
  });
  protected readonly collectionDay = computed(() => {
    const procedure = this.procedure();
    return procedure === null ? null : day(procedure.collectionDay);
  });
  protected readonly holdOff = computed(() => this.view()?.hold.holds === false);

  /** La table l'attend après un geste, pour garder ses boutons occupés jusqu'au bout. */
  protected readonly reload = (): Promise<void> => this.load();

  constructor() {
    if (this.pane() === 'invoices') void this.start();
  }

  protected selectPane(pane: string): void {
    this.pane.set(pane);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [PANE_PARAM]: pane === RESTAURANTS ? RESTAURANTS : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (pane === 'invoices' && this.view() === null) void this.start();
  }

  protected chooseCycle(closesAt: string): void {
    this.chosen.set(closesAt);
    void this.loadCalendar();
  }

  protected async chooseEntity(entityId: string): Promise<void> {
    this.entityId.set(entityId);
    this.view.set(null);
    await this.load();
  }

  protected async start(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const living = (await this.entitiesApi.list()).filter((entity) => entity.archivedAt === null);
      this.entities.set(living);
      this.entityId.set(living[0]?.id ?? null);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Les entités émettrices sont illisibles.'));
      this.loading.set(false);
      return;
    }
    await this.load();
  }

  /** Relit les factures ; un échec garde celles qui sont à l'écran. */
  protected async load(): Promise<void> {
    const entityId = this.entityId();
    if (entityId === null) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      const { from, to } = closingWindow(parisToday());
      // À côté : les manques ne retiennent pas l'affichage des factures.
      void this.loadMissing();
      this.view.set(await this.api.closures(entityId, from, to));
      void this.loadCalendar();
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Les factures du cycle sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadMissing(): Promise<void> {
    try {
      this.unconfirmed.set((await this.api.unconfirmedDeliveries()).orders);
      this.missingError.set(null);
    } catch (caught) {
      this.missingError.set(httpErrorMessage(caught, 'Les bons à constater sont illisibles.'));
    }
  }

  private async loadCalendar(): Promise<void> {
    const cycle = this.cycle();
    const entityId = this.entityId();
    if (cycle === null || entityId === null) return;
    const month = cycleMonth(cycle);
    const shown = this.calendar();
    if (shown?.legalEntityId === entityId && shown.month === month) return;
    try {
      this.calendar.set(await this.rhythmsApi.calendar(entityId, month));
    } catch {
      this.calendar.set(null);
    }
  }
}
