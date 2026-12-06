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
import {
  ADJUSTMENT_PROPOSALS_DEFAULT_PAGE_SIZE,
  type AdjustmentProposalView,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPaginatorComponent,
  type FoldPaginatorLabels,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { fateSentence } from '../adjustment-proposal-wording';
import { ProposalCard } from '../proposal-card/proposal-card';

/** Le paginator parle anglais par défaut ; cet écran, non. */
const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Propositions par page',
  perPage: 'par page',
  nav: 'Pagination de mes propositions',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucune proposition',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

/** Une proposition de l'appelant : son sort en une phrase, et « Retirer » tant qu'elle attend. */
interface MineRow {
  readonly proposal: AdjustmentProposalView;
  readonly id: string;
  readonly fate: string;
  readonly withdrawable: boolean;
}

/**
 * **Rattrapages › Mes propositions** (plan `le-pointage-et-les-rattrapages.md`) : les propositions de l'appelant, de la plus récente à la plus
 * ancienne, avec leur sort — en attente, en cours, validée, refusée avec sa
 * note, retirée, échouée avec le message du propriétaire. La cloche ne
 * prévient pas l'auteur : c'est ici qu'il lit la décision.
 *
 * « Retirer » une proposition en attente demande `b2b_accounting_adjustments:write`.
 */
@Component({
  selector: 'app-my-proposals-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPaginatorComponent,
    ProposalCard,
  ],
  templateUrl: './my-proposals-tab.html',
  styleUrl: './my-proposals-tab.scss',
})
export class MyProposalsTab {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly pageSize = ADJUSTMENT_PROPOSALS_DEFAULT_PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;

  private readonly proposals = signal<readonly AdjustmentProposalView[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Le refus du dernier retrait, tel que le serveur l'a rédigé. */
  protected readonly refusal = signal<string | null>(null);
  protected readonly busyId = signal<string | null>(null);

  private readonly canWrite = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );

  protected readonly rows = computed<readonly MineRow[]>(() =>
    this.proposals().map((proposal) => ({
      proposal,
      id: proposal.id,
      fate: fateSentence(proposal),
      withdrawable: this.canWrite() && proposal.status === 'pending',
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

  /** Lit une page ; un échec garde la page d'avant à l'écran (échec partiel). */
  protected async load(page: number): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const view = await this.api.proposals({
        status: null,
        mine: true,
        page,
        pageSize: this.pageSize,
        search: this.search(),
      });
      this.proposals.set(view.proposals);
      this.total.set(view.total);
      this.page.set(view.page);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Vos propositions sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** « Retirer » : rien ne change sur la commande ; la proposition reste, retirée. */
  protected async withdraw(proposal: AdjustmentProposalView): Promise<void> {
    if (this.busyId() !== null) {
      return;
    }
    const subject = `withdraw:${proposal.id}`;
    this.busyId.set(proposal.id);
    this.refusal.set(null);
    try {
      await this.api.withdrawProposal(proposal.id, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success(`Proposition de la commande ${proposal.orderReference} retirée.`);
    } catch (caught) {
      this.refusal.set(httpErrorMessage(caught, 'La proposition n’a pas pu être retirée.'));
    } finally {
      this.busyId.set(null);
    }
    await this.load(this.page());
  }
}
