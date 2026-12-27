import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { DirectDebitBlockView } from '@lfd/contracts';
import type { InvoiceDossierView, StatementCycleView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldBackLinkComponent,
  FoldPageLayoutComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { saveBlob } from '../../shared/download/save-blob';
import { cycleLabel } from '../../fiche-client/facturation/cycle-statement-labels';
import { CycleStatementService } from '../../fiche-client/facturation/cycle-statement.service';
import { DirectDebitBlocksService } from '../direct-debit-blocks.service';
import { type InvoiceDossierSheet, InvoiceDossierService } from '../invoice-dossier.service';
import { billTitle, euros } from '../invoice-dossier-format';
import { DossierAlerts } from './dossier-alerts/dossier-alerts';
import { DossierGaps } from './dossier-gaps/dossier-gaps';
import { DossierInvoice } from './dossier-invoice/dossier-invoice';
import { DossierOrders } from './dossier-orders/dossier-orders';

/**
 * `idle` : rien de choisi. `conflict` : un bon figé empêche le calcul (409), et
 * le serveur le nomme. `not-found` : la société n'existe pas (404).
 */
export type DossierState = 'idle' | 'loading' | 'ready' | 'conflict' | 'not-found' | 'error';

/** Les fichiers, dans l'ordre de l'écran. */
/** Les paramètres d'adresse : la société et la clôture de la période regardées. */
export const DOSSIER_COMPANY_PARAM = 'societe';
export const DOSSIER_PERIOD_PARAM = 'periode';

const SHEETS: readonly { readonly sheet: InvoiceDossierSheet; readonly label: string }[] = [
  { sheet: 'invoice', label: 'La facture' },
  { sheet: 'orders', label: 'Les bons' },
  { sheet: 'lines', label: 'Les lignes des bons' },
  { sheet: 'gaps', label: 'Les écarts' },
];

/**
 * Vue **Dossier de facturation** de la Comptabilité (plan
 * `documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md`).
 *
 * Écrit pour qu'un expert-comptable refasse chaque chiffre à la main : les
 * signalements d'abord, puis la facture et sa ventilation, les écarts avec leurs
 * formules, enfin les bons. Rien n'est calculé ici.
 *
 * Les sociétés proposées sont celles **au crédit mensuel** (la liste des
 * blocages du prélèvement, sous le même droit) : le dossier vise les payeurs au
 * compte, et la liste de tous les comptes relève de `b2b_companies:read`.
 */
@Component({
  selector: 'app-invoice-dossier-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DossierAlerts,
    DossierGaps,
    DossierInvoice,
    DossierOrders,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldBackLinkComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './invoice-dossier-page.html',
  styleUrl: './invoice-dossier-page.scss',
})
export class InvoiceDossierPage {
  private readonly api = inject(InvoiceDossierService);
  private readonly cyclesApi = inject(CycleStatementService);
  private readonly companiesApi = inject(DirectDebitBlocksService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly sheets = SHEETS;
  protected readonly choicesFailed = signal(false);
  protected readonly companies = signal<readonly DirectDebitBlockView[]>([]);
  protected readonly cycles = signal<readonly StatementCycleView[]>([]);
  protected readonly companyId = signal<string | null>(null);
  /** La période choisie — sa clôture ISO, son identité (R5). */
  protected readonly period = signal<string | null>(null);

  protected readonly state = signal<DossierState>('idle');
  /** Le message du serveur sur un 409 — il nomme le bon, on l'affiche tel quel. */
  protected readonly conflict = signal('');
  protected readonly dossier = signal<InvoiceDossierView | null>(null);
  /** Les factures du cycle quand il y en a plusieurs ; `null` : une seule, montrée sans nom. */
  protected readonly severalBills = computed(() => {
    const bills = this.dossier()?.invoices ?? [];
    return bills.length > 1 ? bills : null;
  });
  protected readonly billTitle = billTitle;
  protected readonly euros = euros;
  protected readonly exporting = signal<InvoiceDossierSheet | null>(null);

  protected readonly companyChoices = computed<FoldSelectOption<string>[]>(() =>
    this.companies().map((company) => ({
      value: company.companyId,
      label: `${company.enseigne || company.raisonSociale} — ${company.reference}`,
    })),
  );

  protected readonly cycleChoices = computed<FoldSelectOption<string>[]>(() =>
    this.cycles().map((cycle) => ({ value: cycle.periodClosesAt, label: cycleLabel(cycle) })),
  );

  constructor() {
    void this.loadChoices();
  }

  protected async loadChoices(): Promise<void> {
    this.choicesFailed.set(false);
    try {
      const [companies, { cycles }] = await Promise.all([
        this.companiesApi.list(),
        this.cyclesApi.cycles(),
      ]);
      this.companies.set(companies);
      this.cycles.set(cycles);
      this.period.set(cycles[0]?.periodClosesAt ?? null);
    } catch {
      this.choicesFailed.set(true);
      return;
    }
    // L'adresse rend ce qu'on regardait : un rechargement revient au même dossier.
    const params = this.route.snapshot.queryParamMap;
    const companyId = params.get(DOSSIER_COMPANY_PARAM);
    if (companyId !== null) {
      await this.onCompany(companyId, params.get(DOSSIER_PERIOD_PARAM));
    }
  }

  /**
   * Le payeur choisi, ses périodes (lot M4a) : un client hebdomadaire a ses
   * semaines. La période choisie reste si elle est aussi l'une des siennes,
   * sinon la plus récente des siennes la remplace. `wanted` est la période lue
   * dans l'adresse au chargement.
   */
  protected async onCompany(companyId: string, wanted: string | null = null): Promise<void> {
    this.companyId.set(companyId);
    this.state.set('loading');
    try {
      const { cycles } = await this.cyclesApi.cycles(companyId);
      this.cycles.set(cycles);
      const asked = wanted ?? this.period();
      const kept = cycles.find((cycle) => cycle.periodClosesAt === asked);
      this.period.set(kept?.periodClosesAt ?? cycles[0]?.periodClosesAt ?? null);
    } catch {
      this.dossier.set(null);
      this.state.set('error');
      return;
    }
    await this.load();
  }

  protected onPeriod(period: string): void {
    this.period.set(period);
    void this.load();
  }

  protected async load(): Promise<void> {
    const companyId = this.companyId();
    const period = this.period();
    if (companyId === null || period === null) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [DOSSIER_COMPANY_PARAM]: companyId, [DOSSIER_PERIOD_PARAM]: period },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.state.set('loading');
    try {
      this.dossier.set(await this.api.dossier(companyId, period));
      this.state.set('ready');
    } catch (error) {
      this.dossier.set(null);
      this.state.set(stateOfFailure(error));
      this.conflict.set(httpErrorMessage(error, 'Un bon empêche le calcul du dossier.'));
    }
  }

  protected async download(sheet: InvoiceDossierSheet): Promise<void> {
    const companyId = this.companyId();
    const period = this.period();
    if (companyId === null || period === null) {
      return;
    }
    this.exporting.set(sheet);
    try {
      const file = await this.api.exportCsv(companyId, period, sheet);
      saveBlob(file.blob, file.fileName ?? `DOSSIER-SIMULE-${sheet}.csv`);
    } catch (error) {
      this.notify.error(error, 'Le téléchargement a échoué. Réessayez dans un instant.');
    } finally {
      this.exporting.set(null);
    }
  }
}

/** 404 et 409 ont leur propre état ; tout le reste est une lecture échouée. */
export function stateOfFailure(error: unknown): DossierState {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 404) {
      return 'not-found';
    }
    if (error.status === 409) {
      return 'conflict';
    }
  }
  return 'error';
}
