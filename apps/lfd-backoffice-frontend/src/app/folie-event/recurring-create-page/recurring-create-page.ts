import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { FolieEventCompanyView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { GestureIntents } from '../../shared/gesture-intents';
import { CardAccounts } from '../data/card-accounts';
import { Gesture } from '../data/gesture';
import { choiceOptions, companyOptions } from '../data/labels';
import { NO_ACCOUNT } from '../data/payment-draft';
import { type ProgrammeChoices, ProgrammeService } from '../data/programme.service';
import { NEW_RECURRING, planOf, type RecurringDraft } from '../data/recurring-draft';
import { RecurringEventsService } from '../data/recurring-events.service';
import { RecurringForm } from '../recurring-form/recurring-form';

type LoadState = 'loading' | 'error' | 'ready';

const DECLARE = 'declare-recurring';
const NO_CHOICES: ProgrammeChoices = { venues: [], themes: [] };

/** **Régler un rendez-vous.** Aucune date n'est créée : on voit d'abord le calendrier. */
@Component({
  selector: 'app-fe-recurring-create-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RecurringForm,
  ],
  templateUrl: './recurring-create-page.html',
  styleUrl: './recurring-create-page.scss',
})
export class RecurringCreatePage {
  private readonly api = inject(RecurringEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  protected readonly state = signal<LoadState>('loading');
  private readonly companyList = signal<readonly FolieEventCompanyView[]>([]);
  protected readonly companies = computed(() => companyOptions(this.companyList()));
  readonly company = signal<string | null>(null);
  readonly draft = signal<RecurringDraft>(NEW_RECURRING);
  protected readonly accounts = new CardAccounts();
  private readonly choices = signal(NO_CHOICES);
  protected readonly choicesFailed = signal(false);
  protected readonly venues = computed(() => choiceOptions(this.choices().venues, null));
  protected readonly themes = computed(() => choiceOptions(this.choices().themes, null));
  readonly canSubmit = computed(
    () => this.company() !== null && planOf(this.draft(), null) !== null && !this.gesture.busy(),
  );

  constructor() {
    void this.load();
    effect(() => {
      const company = this.company();
      untracked(() => void this.loadChoices(company));
    });
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.companyList.set(await this.programme.companies());
      const [first, ...others] = this.companies();
      this.company.set(others.length === 0 ? (first?.value ?? null) : null);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async submit(): Promise<void> {
    const [legalEntityId, plan] = [this.company(), planOf(this.draft(), null)];
    if (!this.canSubmit() || legalEntityId === null || plan === null) {
      return;
    }
    await this.gesture.run('L’événement récurrent n’a pas pu être créé.', async () => {
      const { id } = await this.api.declare(
        { legalEntityId, ...plan },
        this.intents.keyFor(DECLARE),
      );
      this.intents.done(DECLARE);
      await this.router.navigate(['/folie-event/rendez-vous', id]);
    });
  }

  /** Les lieux, les thèmes et le compte sont d'une seule société : en changer les remet à choisir. */
  async loadChoices(company = this.company()): Promise<void> {
    this.draft.update((draft) => ({
      ...draft,
      venueId: null,
      slots: draft.slots.map((slot) => ({ ...slot, themeIds: [] })),
      payment: { ...draft.payment, account: NO_ACCOUNT },
    }));
    void this.accounts.follow(
      company === null ? null : () => this.programme.cardAccountsOf(company),
    );
    this.choices.set(NO_CHOICES);
    this.choicesFailed.set(false);
    if (company === null) {
      return;
    }
    try {
      const choices = await this.programme.choicesOf(company);
      if (this.company() === company) {
        this.choices.set(choices);
      }
    } catch {
      this.choicesFailed.set(true);
    }
  }
}
