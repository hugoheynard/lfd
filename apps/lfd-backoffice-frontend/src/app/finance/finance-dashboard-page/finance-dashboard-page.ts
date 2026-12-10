import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ChorusInvoiceView, LegalEntityRecordView } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldBadgeVariant,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { ChorusDepositsService } from '../../comptabilite/chorus-deposits.service';
import { LegalEntityRecordsService } from '../../comptabilite/legal-entity-records.service';
import {
  legalEntityStateLabel,
  legalEntityStateVariant,
} from '../../comptabilite/legal-entity-state';
import { PaymentLinksService } from '../../comptabilite/payment-links.service';

/** Ce qui attend un geste sur les liens de paiement. */
interface PendingPayments {
  readonly openLinks: number;
  readonly ordersAwaiting: number;
}

/**
 * **Finance › Tableau de bord** — ce qui attend un geste, entité par entité.
 *
 * Bâti sur trois lectures qui existent déjà, toutes servies par des contrôleurs
 * Finance seuls (`plan-espace-lfd-et-espace-lfc.md`, § 2.10) — donc ouvertes à
 * qui franchit la garde de `/finance`, et chaque tuile mène à un écran que la
 * même garde ouvre :
 *
 * - `admin/legal-entities` : l'état de chaque entité (`canCollect`, rédigé par
 *   le serveur) et le compte créancier en attente de revue ;
 * - `admin/accounting/chorus/invoices/to-deposit` : les factures à déposer,
 *   comptées par entité émettrice ;
 * - `admin/accounting/payment-links` et `…/orders` : les liens ouverts et les
 *   commandes qui attendent leur règlement par carte.
 *
 * La liste des entités est la lecture qui porte l'écran : sans elle, rien à
 * montrer. Les deux autres peuvent tomber seules — la page reste, et le dit.
 */
@Component({
  selector: 'app-finance-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './finance-dashboard-page.html',
  styleUrl: './finance-dashboard-page.scss',
})
export class FinanceDashboardPage {
  private readonly records = inject(LegalEntityRecordsService);
  private readonly chorus = inject(ChorusDepositsService);
  private readonly payments = inject(PaymentLinksService);

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly entities = signal<readonly LegalEntityRecordView[]>([]);
  /** `null` quand la file n'a pas pu être lue : un zéro mentirait. */
  protected readonly toDeposit = signal<readonly ChorusInvoiceView[] | null>(null);
  protected readonly pendingPayments = signal<PendingPayments | null>(null);
  protected readonly partialErrors = signal<readonly string[]>([]);

  /** Les entités en service : une entité archivée n'émet plus, rien ne l'attend. */
  protected readonly activeEntities = computed(() =>
    this.entities().filter((entity) => entity.archivedAt === null),
  );

  /** Les factures à déposer sur Chorus Pro, par entité émettrice. */
  private readonly toDepositByEntity = computed(() => {
    const counts = new Map<string, number>();
    for (const invoice of this.toDeposit() ?? []) {
      counts.set(invoice.legalEntityId, (counts.get(invoice.legalEntityId) ?? 0) + 1);
    }
    return counts;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    this.partialErrors.set([]);
    const [entities, chorus, links, orders] = await Promise.allSettled([
      this.records.list(),
      this.chorus.list('to-deposit'),
      this.payments.listLinks(),
      this.payments.listOrders(),
    ]);
    const partial: string[] = [];

    if (entities.status === 'fulfilled') {
      this.entities.set(entities.value);
    } else {
      this.loadError.set(httpErrorMessage(entities.reason, 'Entités juridiques illisibles.'));
    }

    if (chorus.status === 'fulfilled') {
      this.toDeposit.set(chorus.value.invoices);
    } else {
      this.toDeposit.set(null);
      partial.push(httpErrorMessage(chorus.reason, 'Factures Chorus Pro illisibles.'));
    }

    if (links.status === 'fulfilled' && orders.status === 'fulfilled') {
      this.pendingPayments.set({
        openLinks: links.value.filter((link) => link.status === 'open').length,
        ordersAwaiting: orders.value.length,
      });
    } else {
      this.pendingPayments.set(null);
      const reason: unknown =
        links.status === 'rejected'
          ? links.reason
          : orders.status === 'rejected'
            ? orders.reason
            : null;
      partial.push(httpErrorMessage(reason, 'Liens de paiement illisibles.'));
    }

    this.partialErrors.set(partial);
    this.loading.set(false);
  }

  protected stateLabel(entity: LegalEntityRecordView): string {
    return legalEntityStateLabel(entity);
  }

  protected stateVariant(entity: LegalEntityRecordView): FoldBadgeVariant {
    return legalEntityStateVariant(entity);
  }

  /** Le nombre de factures à déposer pour cette entité, `null` si la file est illisible. */
  protected toDepositFor(entity: LegalEntityRecordView): number | null {
    return this.toDeposit() === null ? null : (this.toDepositByEntity().get(entity.id) ?? 0);
  }
}
