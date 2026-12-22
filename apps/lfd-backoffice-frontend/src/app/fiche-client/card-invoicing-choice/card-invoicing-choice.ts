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
import type { LegalEntityView, PayerBillingModeView } from '@lfd/contracts';
import {
  CARD_GROUPING_REASON_MAX,
  type CardGroupingName,
  type PayerCardInvoicingView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldTextareaComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { effectiveClosureSentence } from '../../comptabilite/billing-rhythm-wording';
import { longDay } from '../../comptabilite/collection-month-wording';
import { LegalEntitiesService } from '../../comptabilite/legal-entities.service';
import { NotifyService } from '../../notify.service';
import { PayerBillingModeService } from '../facturation/payer-billing-mode.service';
import { PayerCardInvoicingService } from '../facturation/payer-card-invoicing.service';

type LoadState = 'loading' | 'ready' | 'error' | 'no-entity';

/** Les deux réglages, dans les mots de l'écran. */
export const CARD_GROUPING_LABELS: Readonly<Record<CardGroupingName, string>> = {
  per_order: 'À chaque commande',
  per_period: 'Regroupée (suit le mode de facturation)',
};

const GROUPING_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'per_order', icon: 'receipt', label: CARD_GROUPING_LABELS.per_order },
  { value: 'per_period', icon: 'calendar', label: CARD_GROUPING_LABELS.per_period },
];

function isGrouping(value: string): value is CardGroupingName {
  return value === 'per_order' || value === 'per_period';
}

/**
 * **La facture des paiements par carte d'un pro** — une par commande, ou une
 * seule par période de son mode de facturation
 * (`plan-facture-carte-regroupee.md`, § 3.6, § 8.6).
 *
 * Même forme que le moyen d'encaissement : le toggle montre, il n'écrit rien
 * tant qu'on n'a pas enregistré ; le motif est obligatoire ; la confirmation
 * annonce la date d'effet, que le serveur pose (immédiate si aucune commande
 * carte n'attend sa facture, sinon la prochaine clôture) ; un changement
 * programmé s'annule. Les refus — client public, changement de mode
 * programmé — reviennent avec les mots du serveur, l'écran ne les devine pas.
 *
 * Un site facturé chez son principal lit le réglage du principal et ne le
 * change pas ici.
 */
@Component({
  selector: 'app-card-invoicing-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldTextareaComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './card-invoicing-choice.html',
  styleUrl: './card-invoicing-choice.scss',
})
export class CardInvoicingChoice {
  readonly companyId = input.required<string>();

  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly api = inject(PayerCardInvoicingService);
  private readonly modes = inject(PayerBillingModeService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canRead = computed(() => this.permissions.can('b2b_accounting:read'));
  /** Le droit de celui qui règle le mode de facturation (§ 3.6). */
  protected readonly canWrite = computed(() => this.permissions.can('b2b_accounting:write'));

  protected readonly options = GROUPING_OPTIONS;
  protected readonly reasonMax = CARD_GROUPING_REASON_MAX;

  protected readonly state = signal<LoadState>('loading');
  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  protected readonly entityId = signal<string | null>(null);
  protected readonly view = signal<PayerCardInvoicingView | null>(null);
  protected readonly mode = signal<PayerBillingModeView | null>(null);
  protected readonly shown = signal<CardGroupingName>('per_order');
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly entityOptions = computed(() =>
    this.entities().map((entity) => ({ value: entity.id, label: entity.name })),
  );

  /** Le réglage qui fera foi si l'on ne fait rien : le programmé, sinon le courant. */
  private readonly standing = computed(
    (): CardGroupingName | null =>
      this.view()?.scheduled?.grouping ?? this.view()?.grouping ?? null,
  );

  protected readonly current = computed(() => {
    const view = this.view();
    if (view === null) {
      return '';
    }
    const label = CARD_GROUPING_LABELS[view.grouping];
    return view.since === null
      ? `${label}, par défaut`
      : `${label}, depuis le ${longDay(view.since)}`;
  });

  protected readonly scheduled = computed(() => {
    const next = this.view()?.scheduled ?? null;
    return next === null
      ? null
      : {
          label: CARD_GROUPING_LABELS[next.grouping],
          effectiveOn: longDay(next.effectiveAt),
          reason: next.reason,
        };
  });

  protected readonly follows = computed(() => this.view()?.followsPayer ?? null);

  protected readonly changing = computed(() => {
    const standing = this.standing();
    return standing !== null && this.shown() !== standing;
  });

  protected readonly locked = computed(() => this.follows() !== null || this.scheduled() !== null);

  protected readonly reasonMissing = computed(() => this.reason().trim() === '');

  protected readonly canSave = computed(
    () =>
      this.canWrite() &&
      !this.busy() &&
      !this.locked() &&
      this.changing() &&
      !this.reasonMissing() &&
      this.reason().length <= CARD_GROUPING_REASON_MAX,
  );

  /** La date d'effet, dite avant le geste (§ 8.6) : le serveur la pose, l'écran l'annonce. */
  protected readonly effectiveSentence = computed(
    () =>
      'Si aucune commande payée par carte de ce client n’attend encore sa facture, le réglage ' +
      'prendra effet immédiatement. Sinon, il prendra effet ' +
      `${effectiveClosureSentence(this.mode()?.upcomingClosures ?? [])}, à la prochaine clôture ` +
      'de son mode : les factures déjà émises ne changent pas.',
  );

  constructor() {
    effect(() => {
      const id = this.companyId();
      untracked(() => {
        if (this.canRead()) {
          void this.load(id);
        }
      });
    });
  }

  protected async load(companyId: string = this.companyId()): Promise<void> {
    this.state.set('loading');
    try {
      const living = (await this.entitiesApi.list()).filter((entity) => entity.archivedAt === null);
      this.entities.set(living);
      const chosen =
        living.find((entity) => entity.id === this.entityId())?.id ?? living[0]?.id ?? null;
      this.entityId.set(chosen);
      if (chosen === null) {
        this.view.set(null);
        this.state.set('no-entity');
        return;
      }
      const view = await this.api.get(chosen, companyId);
      this.view.set(view);
      // Un site facturé chez un autre n'a pas de mode à lui : rien à annoncer.
      this.mode.set(view.followsPayer === null ? await this.modes.get(chosen, companyId) : null);
      this.reason.set('');
      this.shown.set(view.scheduled?.grouping ?? view.grouping);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async chooseEntity(entityId: string): Promise<void> {
    this.entityId.set(entityId);
    this.refusal.set(null);
    await this.load();
  }

  protected choose(value: string): void {
    if (isGrouping(value)) {
      this.shown.set(value);
    }
  }

  /** Revenir au réglage qui fait foi, sans rien enregistrer. */
  protected keep(): void {
    const standing = this.standing();
    if (standing !== null) {
      this.shown.set(standing);
    }
    this.reason.set('');
    this.refusal.set(null);
  }

  protected async save(): Promise<void> {
    const entityId = this.entityId();
    if (entityId === null || !this.canSave()) {
      return;
    }
    const grouping = this.shown();
    await this.act(
      () => this.api.set(entityId, this.companyId(), { grouping, reason: this.reason().trim() }),
      () => this.outcomeOf(grouping),
    );
  }

  protected async cancelScheduled(): Promise<void> {
    const entityId = this.entityId();
    if (entityId !== null) {
      await this.act(
        () => this.api.cancelScheduled(entityId, this.companyId()),
        () => 'Changement de la facture des paiements par carte annulé.',
      );
    }
  }

  /** Ce que la vue relue dit du geste : posé tout de suite, ou programmé à une clôture. */
  private outcomeOf(grouping: CardGroupingName): string {
    const label = CARD_GROUPING_LABELS[grouping];
    const view = this.view();
    if (view?.scheduled?.grouping === grouping) {
      return `${label} à partir de la clôture du ${longDay(view.scheduled.effectiveAt)}.`;
    }
    if (view !== null && view.scheduled === null && view.grouping === grouping) {
      return `${label}, dès maintenant.`;
    }
    return `Facture des paiements par carte « ${label} » enregistrée.`;
  }

  /** Un geste : son refus reste à l'écran avec les mots du serveur ; un succès relit, puis le dit. */
  private async act(gesture: () => Promise<void>, said: () => string): Promise<void> {
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await gesture();
      await this.load();
      this.notify.success(said());
    } catch (error) {
      this.refusal.set(
        httpErrorMessage(
          error,
          'Le changement de la facture des paiements par carte a été refusé.',
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
