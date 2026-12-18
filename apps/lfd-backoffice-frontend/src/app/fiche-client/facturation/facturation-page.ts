import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';
import type { AdminOrderRow } from '@lfd/contracts';
import {
  formatCents,
  formatOrderDate,
  paymentStatusLabel,
  paymentStatusVariant,
} from '@lfd/b2b-ui/order';

import type { AdminCompanyDetail } from '../../comptes-clients/admin-company';
import { CompanyDetailStore } from '../../comptes-clients/company-cache/company-detail.store';
import { AdminOrdersService } from '../../commandes/orders.service';
import { IssuedInvoicesService } from '../../comptabilite/issued-invoices.service';
import { NotifyService } from '../../notify.service';
import { periodCsv, periodFileName } from './billing-csv';
import { CardInvoicingChoice } from '../card-invoicing-choice/card-invoicing-choice';
import { CycleStatementCard } from './cycle-statement-card/cycle-statement-card';
import { CollectionReturnsCard } from '../collection-returns-card/collection-returns-card';
import { DetachedUnpaidCard } from '../detached-unpaid-card/detached-unpaid-card';
import { InHouseRecapsCard } from '../in-house-recaps-card/in-house-recaps-card';
import { IssuedInvoicesCard } from '../issued-invoices-card/issued-invoices-card';
import { PeriodQuotesCard } from '../period-quotes-card/period-quotes-card';
import { PayerBillingModeNote } from '../payer-billing-mode-note/payer-billing-mode-note';
import { TransferInvoicesCard } from '../transfer-invoices-card/transfer-invoices-card';
import { watchCompanySubjects } from '../../comptes-clients/company-cache/company-subjects';
import {
  groupByYear,
  ledgerRows,
  periodDueDate,
  splitForBilling,
  uninvoicedClosed,
  yearOf,
  type LedgerRow,
  type YearGroup,
} from './billing-periods';

type LoadState = 'loading' | 'ready' | 'error';

/** Combien de commandes on ramène. Plafond serveur = 200. */
const ORDERS_WINDOW = 200;

/**
 * **Facturation** d'un compte : ce qu'il reste à facturer, et ce qui est déjà
 * réglé.
 *
 * Deux colonnes, et le partage tient à une colonne de la base : `payment_status`
 * vaut `not_required` **exactement quand** la commande part sur le terme
 * mensuel. À gauche ces commandes-là, rangées par mois, la **période en cours**
 * en tête ; à droite celles réglées à la commande.
 *
 * **C'est une lecture, pas un moteur.** Aucune facture n'existe dans le système
 * (cf. [`architecture-facturation.md`](../../../../../documentation/b2b/architecture-facturation.md)) :
 * cet écran rassemble ce qui devra l'être, pour que le chiffre se reporte dans
 * le logiciel comptable sans être recomposé à la main. Il n'invente donc ni
 * numéro, ni statut de facture, ni échéance négociée — la date annoncée est la
 * **clôture** de la période, calculée, et l'écran le dit.
 */
@Component({
  selector: 'app-client-facturation-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CardInvoicingChoice,
    CollectionReturnsCard,
    CycleStatementCard,
    DetachedUnpaidCard,
    IssuedInvoicesCard,
    PeriodQuotesCard,
    InHouseRecapsCard,
    PayerBillingModeNote,
    TransferInvoicesCard,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './facturation-page.html',
  styleUrl: './facturation-page.scss',
})
export class ClientFacturationPage {
  readonly id = input.required<string>();

  private readonly orders = inject(AdminOrdersService);
  private readonly invoices = inject(IssuedInvoicesService);
  private readonly details = inject(CompanyDetailStore);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);

  protected readonly state = signal<LoadState>('loading');
  private readonly rows = signal<readonly AdminOrderRow[]>([]);
  protected readonly company = signal<AdminCompanyDetail | null>(null);
  /** Les commandes que les factures émises portent ; `null` si elles n'ont pas pu être lues. */
  private readonly invoicedOrderIds = signal<ReadonlySet<string> | null>(null);

  /** Le payeur d'un site facturé chez lui (même règle que la carte du mode), sinon `null`. */
  protected readonly billedBy = computed(() => {
    const hierarchy = this.company()?.hierarchy;
    if (hierarchy === undefined || hierarchy.parent === null) {
      return null;
    }
    return hierarchy.follows.some((follow) => follow.aspect === 'billing')
      ? hierarchy.parent.enseigne
      : null;
  });

  protected readonly split = computed(() => splitForBilling(this.rows(), new Date()));

  /** La période qui accumule encore — `null` si rien n'a été porté au compte ce mois-ci. */
  protected readonly openPeriod = computed(
    () => this.split().periods.find((period) => period.open) ?? null,
  );

  /**
   * Ce qu'aucune facture ne porte encore dans les mois clos — `null` si les
   * factures n'ont pas pu être lues : la tuile ne devine pas.
   */
  protected readonly closedUninvoiced = computed(() => {
    const invoiced = this.invoicedOrderIds();
    return invoiced === null ? null : uninvoicedClosed(this.split(), invoiced);
  });

  /**
   * Le registre, **par année**. Un exercice se lit année par année, et le
   * passage de l'une à l'autre est une rupture, pas une ligne de plus.
   *
   * Une seule grille pour les deux régimes : août au compte et août à la
   * commande partagent la ligne, donc la hauteur. Deux colonnes indépendantes
   * auraient glissé l'une par rapport à l'autre dès le premier mois dépareillé.
   */
  protected readonly years = computed<readonly YearGroup<LedgerRow>[]>(() =>
    groupByYear(ledgerRows(this.split()), (row) => yearOf(row.key)),
  );

  /** Le compte règle-t-il au mois ? Faux ⇒ la colonne de gauche s'explique. */
  protected readonly onAccount = computed(() => (this.company()?.grantedTerms.length ?? 0) > 0);

  /**
   * Le crédit est accordé, mais la comptabilité a bloqué le prélèvement : les
   * commandes À VENIR se règlent par carte. Ce qui est déjà au compte reste dans
   * son cycle — d'où un avertissement, pas une colonne qui se vide.
   */
  protected readonly debitSuspended = computed(
    () => this.onAccount() && this.company()?.directDebitBlocked === true,
  );

  /** Ce qui a été réglé à l'unité, en centimes — le pendant du total « au compte ». */
  protected readonly perOrderTotalCents = computed(() =>
    this.split().perOrder.reduce((sum, order) => sum + order.totalCents, 0),
  );

  /** Vrai quand la fenêtre de lecture est pleine : les mois anciens sont incomplets. */
  protected readonly maybeTruncated = computed(() => this.rows().length === ORDERS_WINDOW);

  protected euros(cents: number): string {
    return formatCents(cents);
  }

  protected day(iso: string): string {
    return formatOrderDate(iso);
  }

  protected closingOf(key: string): string {
    return formatOrderDate(periodDueDate(key));
  }

  protected payment(row: AdminOrderRow): string {
    return paymentStatusLabel(row.paymentStatus);
  }

  protected paymentTone(row: AdminOrderRow): ReturnType<typeof paymentStatusVariant> {
    return paymentStatusVariant(row.paymentStatus);
  }

  /** Ouvrir une commande sans quitter le compte — cf. l'onglet Commandes. */
  protected openOrder(row: AdminOrderRow): void {
    void this.router.navigate(['/comptes-clients', this.id(), 'commandes', row.id]);
  }

  /**
   * Télécharge le relevé d'un mois — les deux régimes dans une seule table.
   *
   * Fabriqué **dans le navigateur**, depuis ce qui est déjà à l'écran : le
   * serveur n'a rien à rendre qu'il ne rende déjà, et un export qui repasserait
   * par lui pourrait dire autre chose que la page qu'on regarde. Le jour où le
   * volume dépassera la fenêtre de lecture, c'est une route qu'il faudra — et
   * l'écran le dit déjà quand la fenêtre est pleine.
   */
  protected exportPeriod(row: LedgerRow): void {
    const csv = periodCsv(row, (order) => paymentStatusLabel(order.paymentStatus));
    const name = periodFileName(this.company()?.reference ?? '', row.key);
    // `text/csv` et non `application/octet-stream` : le système propose alors le
    // tableur, au lieu de demander quoi faire du fichier.
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    // Libéré au tour suivant : révoquer dans la foulée annule le téléchargement
    // sur certains navigateurs, qui n'ont pas encore lu le blob.
    setTimeout(() => URL.revokeObjectURL(url));
    this.notify.success(`Relevé ${row.month} exporté.`);
  }

  constructor() {
    effect(() => {
      void this.load(this.id());
    });
    // Le compte et ses commandes, changés ailleurs : relus en place.
    watchCompanySubjects(['companies', 'orders-all'], () => this.load(this.id(), { quiet: true }));
  }

  /**
   * `quiet` : relecture de fond (le veilleur) — la page reste à l'écran
   * pendant la lecture, et un échec la laisse telle quelle.
   */
  protected async load(
    id: string = this.id(),
    { quiet = false }: { readonly quiet?: boolean } = {},
  ): Promise<void> {
    const background = quiet && this.state() === 'ready';
    if (!background) {
      this.state.set('loading');
    }
    try {
      const [rows, company, invoiced] = await Promise.all([
        this.orders.list({ companyId: id, limit: ORDERS_WINDOW }).then((page) => page.rows),
        this.details.get(id),
        this.invoicedOrdersOf(id),
      ]);
      this.rows.set(rows);
      this.invoicedOrderIds.set(invoiced);
      this.company.set(company ?? null);
      this.state.set('ready');
    } catch {
      if (!background) {
        this.state.set('error');
      }
    }
  }

  /** Les commandes des factures (pas des avoirs) du compte ; `null` sur un échec, sans bloquer l'écran. */
  private async invoicedOrdersOf(id: string): Promise<ReadonlySet<string> | null> {
    try {
      const { invoices } = await this.invoices.ofCompany(id);
      return new Set(
        invoices
          .filter((invoice) => invoice.kind === 'invoice')
          .flatMap((invoice) => invoice.orderIds ?? []),
      );
    } catch {
      return null;
    }
  }
}
