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
import {
  ADJUSTMENT_PROPOSALS_DEFAULT_PAGE_SIZE,
  ADJUSTMENT_PROPOSALS_MAX_PAGE_SIZE,
  type AdjustmentProposalView,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPaginatorComponent,
  FoldPanelHostService,
  type FoldInlineConfirmLabels,
  type FoldPaginatorLabels,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import {
  executingSentence,
  PROPOSAL_GESTURE_WORDS,
  supplementOrderOf,
} from '../../adjustment-proposal-wording';
import { proposalConfirmMessage } from '../../without-money-wording';
import { ProposalCard } from '../proposal-card/proposal-card';
import {
  RejectProposalDialog,
  type RejectProposalDialogData,
} from '../../../commandes/rattrapages/reject-proposal-dialog/reject-proposal-dialog';

/** Le paginator parle anglais par défaut ; cet écran, non. */
const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Propositions par page',
  perPage: 'par page',
  nav: 'Pagination des propositions à valider',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucune proposition',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

/** Une proposition telle que l'onglet la montre : ce qu'on peut en faire, et pourquoi. */
interface ApprovalRow {
  readonly proposal: AdjustmentProposalView;
  readonly id: string;
  /** « Validation en cours » : la phrase qui dit de recharger, puis de valider de nouveau. */
  readonly executing: string | null;
  readonly canValidate: boolean;
  readonly validateLabel: string;
  /** Ce que la validation fera, et le bouton qui la confirme : les mots du geste. */
  readonly confirmMessage: string;
  readonly confirmLabels: Partial<FoldInlineConfirmLabels>;
  /** L'auteur ne refuse pas sa proposition, il la retire ; une validation en cours ne se refuse pas. */
  readonly canReject: boolean;
  /** La phrase d'une proposition de l'appelant ; `null` pour celle d'un autre. */
  readonly mine: string | null;
}

/**
 * **Rattrapages › À valider** (plan `le-pointage-et-les-rattrapages.md`,
 * 29, 30, 33 et 35) : les propositions qui attendent une validation — celles dont une
 * validation est en cours d'abord, puis les autres, de la plus récente à la
 * plus ancienne.
 *
 * « Valider » et « Refuser » demandent `b2b_accounting_adjustments_approval:write`.
 * Une proposition de l'appelant ne se valide qu'avec aussi
 * `b2b_accounting_adjustments_self_approval:write`, et ne se refuse pas : son
 * auteur la retire dans « Mes propositions ». Les refus du serveur
 * s'affichent tels quels. Chaque lecture rend à la page le nombre de
 * propositions qui attendent : c'est le compteur de l'onglet.
 */
@Component({
  selector: 'app-proposals-to-approve-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPaginatorComponent,
    ProposalCard,
  ],
  templateUrl: './proposals-to-approve-tab.html',
  styleUrl: './proposals-to-approve-tab.scss',
})
export class ProposalsToApproveTab {
  /** Le nombre de propositions qui attendent une validation, à chaque lecture. */
  readonly countChange = output<number>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly pageSize = ADJUSTMENT_PROPOSALS_DEFAULT_PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;

  private readonly executing = signal<readonly AdjustmentProposalView[]>([]);
  private readonly pending = signal<readonly AdjustmentProposalView[]>([]);
  protected readonly pendingTotal = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Le refus du dernier geste, tel que le serveur l'a rédigé. */
  protected readonly refusal = signal<string | null>(null);
  protected readonly busyId = signal<string | null>(null);

  protected readonly canApprove = computed(() =>
    this.permissions.can('b2b_accounting_adjustments_approval:write'),
  );
  private readonly canSelfApprove = computed(() =>
    this.permissions.can('b2b_accounting_adjustments_self_approval:write'),
  );

  protected readonly rows = computed<readonly ApprovalRow[]>(() =>
    [...this.executing(), ...this.pending()].map((proposal) => this.rowOf(proposal)),
  );

  /** Le client cherché, posé par la page ; une recherche relit depuis la page 1. */
  readonly search = input('');

  constructor() {
    effect(() => {
      this.search();
      untracked(() => void this.load(1));
    });
  }

  /**
   * Lit les validations en cours et une page des propositions en attente. Un
   * échec garde ce qui était à l'écran (échec partiel).
   */
  protected async load(page: number): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [executing, pending] = await Promise.all([
        this.api.proposals({
          status: 'executing',
          mine: false,
          page: 1,
          pageSize: ADJUSTMENT_PROPOSALS_MAX_PAGE_SIZE,
          search: this.search(),
        }),
        this.api.proposals({
          status: 'pending',
          mine: false,
          page,
          pageSize: this.pageSize,
          search: this.search(),
        }),
      ]);
      const lastPage = Math.max(1, Math.ceil(pending.total / this.pageSize));
      if (pending.proposals.length === 0 && page > lastPage) {
        // La dernière page s'est vidée (une proposition décidée) : on recule d'une page.
        await this.load(lastPage);
        return;
      }
      this.executing.set(executing.proposals);
      this.pending.set(pending.proposals);
      this.pendingTotal.set(pending.total);
      this.page.set(pending.page);
      // Le compteur de l'onglet dit tout ce qui attend, pas le résultat d'une recherche.
      if (this.search().trim() === '') {
        this.countChange.emit(executing.total + pending.total);
      }
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les propositions à valider sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** « Valider » : le geste a lieu chez son propriétaire ; la liste se relit dans tous les cas. */
  protected async approve(proposal: AdjustmentProposalView): Promise<void> {
    if (this.busyId() !== null) {
      return;
    }
    const subject = `approve:${proposal.id}`;
    this.busyId.set(proposal.id);
    this.refusal.set(null);
    try {
      const approval = await this.api.approveProposal(proposal.id, this.intents.keyFor(subject));
      this.intents.done(subject);
      const supplement = supplementOrderOf(approval.result);
      this.notify.success(
        approval.alreadyApproved
          ? `La proposition de la commande ${proposal.orderReference} était déjà validée.`
          : PROPOSAL_GESTURE_WORDS[proposal.act.gesture].approved(
              proposal.orderReference,
              supplement?.orderNumber ?? null,
            ),
      );
    } catch (caught) {
      this.refusal.set(httpErrorMessage(caught, 'La proposition n’a pas pu être validée.'));
    } finally {
      this.busyId.set(null);
    }
    await this.load(this.page());
  }

  /** « Refuser » : la note se saisit dans son dialogue. */
  protected async reject(proposal: AdjustmentProposalView): Promise<void> {
    const rejected = await this.panels.open<RejectProposalDialogData, boolean>(
      RejectProposalDialog,
      { data: { proposal } },
    ).closed;
    if (rejected !== true) {
      return;
    }
    this.notify.success(`Proposition de la commande ${proposal.orderReference} refusée.`);
    await this.load(this.page());
  }

  private rowOf(proposal: AdjustmentProposalView): ApprovalRow {
    const executing = proposal.status === 'executing';
    const canValidate = this.canApprove() && (!proposal.mine || this.canSelfApprove());
    const words = PROPOSAL_GESTURE_WORDS[proposal.act.gesture];
    return {
      proposal,
      id: proposal.id,
      executing: executing ? executingSentence(proposal) : null,
      canValidate,
      validateLabel: executing ? 'Valider de nouveau pour l’achever' : 'Valider',
      confirmMessage: proposalConfirmMessage(proposal),
      confirmLabels: { confirm: words.confirmLabel, cancel: 'Ne pas valider' },
      canReject: this.canApprove() && !proposal.mine && !executing,
      mine: proposal.mine ? this.mineSentence(canValidate) : null,
    };
  }

  private mineSentence(canValidate: boolean): string {
    if (canValidate) {
      return (
        'Votre proposition : vous pouvez la valider vous-même, avec le droit « Valider ses ' +
        'propres rattrapages ». La trace le dira.'
      );
    }
    const withdraw = 'Vous pouvez la retirer dans « Mes propositions ».';
    return this.canApprove()
      ? 'Votre proposition : une autre personne doit la valider. La valider vous-même demande ' +
          `le droit « Valider ses propres rattrapages ». ${withdraw}`
      : `Votre proposition : une autre personne doit la valider. ${withdraw}`;
  }
}
