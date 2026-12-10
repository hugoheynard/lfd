import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { LegalEntityView } from '@lfd/contracts';
import {
  FoldBackLinkComponent,
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldToastService,
  type FoldBadgeVariant,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { AccountBankExportsService } from '../../account-bank-exports.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { legalEntityStateLabel, legalEntityStateVariant } from '../../legal-entity-state';
import { MandateBankExportsService } from '../../mandate-bank-exports.service';
import { BillingModesCard } from '../detail/billing-modes-card/billing-modes-card';
import { CollectionSettingsCard } from '../detail/collection-settings-card/collection-settings-card';
import { InvoicePrefixCard } from '../detail/invoice-prefix-card/invoice-prefix-card';
import { InvoiceTermsCard } from '../detail/invoice-terms-card/invoice-terms-card';
import { MandateSettingsCard } from '../detail/mandate-settings-card/mandate-settings-card';
import { SampleMandateActions } from '../detail/sample-mandate-actions/sample-mandate-actions';
import { TransferDueCard } from '../detail/transfer-due-card/transfer-due-card';

/**
 * **Le prélèvement La Folie Coffee sur une entité** — ce que l'application
 * règle sur ce créancier : mandats, calendrier, plafonds, modes de
 * facturation, virements, et ce qui reste à porter à la banque.
 *
 * Elle se charge par la vue composée du commerce (`LegalEntityView`) : ces
 * réglages sont les siens. La société elle-même — identité, ICS, compte —
 * se règle sur la fiche Finance, à laquelle l'en-tête renvoie.
 *
 * ## Le mandat d'exemple suit `canCollect`, jamais l'envie
 *
 * Ses deux gestes vivent dans `SampleMandateActions`, qui le justifie.
 */
@Component({
  selector: 'app-legal-entity-collection-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBackLinkComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    SampleMandateActions,
    MandateSettingsCard,
    BillingModesCard,
    CollectionSettingsCard,
    TransferDueCard,
    InvoiceTermsCard,
    InvoicePrefixCard,
  ],
  templateUrl: './legal-entity-collection-page.html',
})
export class LegalEntityCollectionPage {
  private readonly api = inject(LegalEntitiesService);
  private readonly toasts = inject(FoldToastService);
  private readonly accountExports = inject(AccountBankExportsService);
  private readonly mandateExports = inject(MandateBankExportsService);

  /** L'identifiant de la route (`withComponentInputBinding`). */
  readonly id = input.required<string>();

  protected readonly entity = signal<LegalEntityView | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  /**
   * Ce qui reste à porter à la banque — deux nombres LUS au serveur, jamais
   * recomptés ici. Les gestes vivent dans les onglets 1 et 2 de la procédure
   * de prélèvement ; la fiche n'en garde qu'un renvoi. `null` tant que la
   * lecture n'a pas abouti.
   */
  protected readonly bankPending = signal<{
    readonly accounts: number;
    readonly mandates: number;
  } | null>(null);
  protected readonly bankPendingFailed = signal(false);

  protected readonly stateLabel = computed(() => {
    const entity = this.entity();
    return entity === null ? '' : legalEntityStateLabel(entity);
  });

  protected readonly stateVariant = computed<FoldBadgeVariant>(() => {
    const entity = this.entity();
    return entity === null ? 'neutral' : legalEntityStateVariant(entity);
  });

  constructor() {
    // Un `input.required` n'est pas fourni à la construction, et le routeur
    // peut changer le segment sans reconstruire la page.
    effect(() => {
      const id = this.id();
      void this.load(id);
      void this.loadBankPending(id);
    });
  }

  protected async load(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.entity.set(await this.api.one(id));
    } catch (caught) {
      this.entity.set(null);
      this.error.set(httpErrorMessage(caught, 'Entité illisible.'));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadBankPending(id: string): Promise<void> {
    this.bankPending.set(null);
    this.bankPendingFailed.set(false);
    try {
      const [accounts, mandates] = await Promise.all([
        this.accountExports.of(id),
        this.mandateExports.of(id),
      ]);
      this.bankPending.set({
        accounts: accounts.toExport.length,
        mandates: mandates.toExportCount,
      });
    } catch {
      this.bankPendingFailed.set(true);
    }
  }

  /**
   * Exécute ce qu'une carte demande, puis **relit** la vue composée : le
   * serveur seul sait ce que l'entité est devenue (`canCollect`, les
   * clôtures, le calendrier) — les deviner ici les ferait diverger.
   */
  protected runSaved(request: {
    readonly action: () => Promise<unknown>;
    readonly said: string;
  }): void {
    void this.run(request.action, request.said);
  }

  private async run(action: () => Promise<unknown>, said: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      this.toasts.show(said, 'success');
      this.entity.set(await this.api.one(this.id()));
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Enregistrement impossible.'));
    } finally {
      this.busy.set(false);
    }
  }
}
