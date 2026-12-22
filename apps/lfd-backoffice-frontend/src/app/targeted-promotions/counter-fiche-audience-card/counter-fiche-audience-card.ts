import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { CounterFichePromotionAudienceValue } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { PromotionsService } from '../promotions.service';

type LoadState = 'loading' | 'ready' | 'error';

/** Les trois valeurs ; leurs libellés sont dans le gabarit. */
const AUDIENCES: readonly CounterFichePromotionAudienceValue[] = ['registered', 'guest', 'none'];

function isAudience(value: string | null): value is CounterFichePromotionAudienceValue {
  return AUDIENCES.some((audience) => audience === value);
}

/**
 * **Fiches du comptoir** (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`,
 * § 4.5) : à quelle clientèle une fiche créée par l'équipe, sans compte client,
 * prend ses promotions. Le réglage vaut pour les saisies faites ensuite ; une
 * commande passée garde son prix. Sous `b2b_pricing`, figé sans `:write`.
 */
@Component({
  selector: 'app-counter-fiche-audience-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './counter-fiche-audience-card.html',
  styleUrl: './counter-fiche-audience-card.scss',
})
export class CounterFicheAudienceCard {
  private readonly api = inject(PromotionsService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canWrite = computed(() => this.permissions.can('b2b_pricing:write'));
  protected readonly state = signal<LoadState>('loading');
  private readonly served = signal<CounterFichePromotionAudienceValue | null>(null);
  /** Le choix en cours ; `null` tant qu'on n'a rien touché. */
  private readonly draft = signal<CounterFichePromotionAudienceValue | null>(null);
  protected readonly pending = signal(false);
  protected readonly failure = signal<string | null>(null);

  protected readonly chosen = computed(() => this.draft() ?? this.served());
  protected readonly canSave = computed(
    () => this.canWrite() && !this.pending() && this.chosen() !== this.served(),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.served.set(await this.api.counterFicheAudience());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected choose(value: string | null): void {
    if (isAudience(value)) {
      this.draft.set(value);
    }
  }

  /** Enregistre le choix, puis relit. Un refus laisse le réglage servi, avec la raison. */
  protected async save(): Promise<void> {
    const audience = this.chosen();
    if (!this.canSave() || audience === null) {
      return;
    }
    this.pending.set(true);
    this.failure.set(null);
    try {
      await this.api.changeCounterFicheAudience(audience);
      this.served.set(await this.api.counterFicheAudience());
      this.draft.set(null);
    } catch (error) {
      this.failure.set(httpErrorMessage(error, "Le réglage n'a pas pu être enregistré."));
    } finally {
      this.pending.set(false);
    }
  }
}
