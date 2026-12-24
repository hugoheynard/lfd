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
import { Router } from '@angular/router';
import type {
  FolieEventRecurringEventView,
  FolieEventRecurringPreviewView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { CardAccounts } from '../data/card-accounts';
import { Gesture } from '../data/gesture';
import { choiceOptions } from '../data/labels';
import { type ProgrammeChoices, ProgrammeService } from '../data/programme.service';
import { planOf, type RecurringDraft, recurringDraftOf } from '../data/recurring-draft';
import { RecurringEventsService } from '../data/recurring-events.service';
import { RecurringForm } from '../recurring-form/recurring-form';
import { RecurringPreview } from '../recurring-preview/recurring-preview';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Modifier un rendez-vous**, en deux temps : voir ce qui va changer, puis
 * valider. Toucher à la saisie efface l'aperçu : on ne valide que ce qu'on a vu.
 */
@Component({
  selector: 'app-fe-recurring-change-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RecurringForm,
    RecurringPreview,
  ],
  templateUrl: './recurring-change-page.html',
  styleUrl: './recurring-change-page.scss',
})
export class RecurringChangePage {
  private readonly api = inject(RecurringEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  protected readonly gesture = new Gesture();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly recurring = signal<FolieEventRecurringEventView | null>(null);
  private readonly choices = signal<ProgrammeChoices>({ venues: [], themes: [] });
  protected readonly accounts = new CardAccounts();
  readonly draft = signal<RecurringDraft | null>(null);
  /** Un tarif en place n'est plus dans la saisie : ses codes promo ne serviront plus. */
  protected readonly dropsTicket = computed(() => {
    const kept = new Set((this.draft()?.tickets ?? []).map(({ id }) => id));
    return (this.recurring()?.ticketTypes ?? []).some(({ id }) => !kept.has(id));
  });
  readonly preview = signal<FolieEventRecurringPreviewView | null>(null);

  protected readonly venues = computed(() =>
    choiceOptions(this.choices().venues, this.recurring()?.venue ?? null),
  );
  /** Les thèmes en service, et ceux de la rotation même archivés depuis. */
  protected readonly themes = computed(() =>
    (this.recurring()?.slots ?? [])
      .flatMap(({ rotation }) => rotation)
      .reduce(
        (options, held) => [
          ...options,
          ...choiceOptions([], held).filter(({ value }) => !options.some((o) => o.value === value)),
        ],
        choiceOptions(this.choices().themes, null),
      ),
  );
  readonly changed = computed(() => {
    const [recurring, draft] = [this.recurring(), this.draft()];
    return (
      recurring !== null &&
      draft !== null &&
      JSON.stringify(draft) !== JSON.stringify(recurringDraftOf(recurring))
    );
  });
  private readonly plan = computed(() => {
    const draft = this.draft();
    return draft === null ? null : planOf(draft, this.recurring()?.payment ?? null);
  });
  readonly canPreview = computed(
    () => this.changed() && this.plan() !== null && !this.gesture.busy(),
  );
  readonly canSave = computed(
    () => this.preview()?.blocking.length === 0 && this.plan() !== null && !this.gesture.busy(),
  );

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.id()): Promise<void> {
    this.state.set('loading');
    try {
      const recurring = await this.api.one(id);
      this.choices.set(await this.programme.choicesOf(recurring.legalEntityId));
      this.recurring.set(recurring);
      void this.accounts.follow(() => this.programme.cardAccountsOf(recurring.legalEntityId));
      this.edit(recurringDraftOf(recurring));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  edit(draft: RecurringDraft): void {
    this.draft.set(draft);
    this.preview.set(null);
  }

  async showPreview(): Promise<void> {
    const [recurring, plan] = [this.recurring(), this.plan()];
    if (!this.canPreview() || recurring === null || plan === null) {
      return;
    }
    this.preview.set(null);
    await this.gesture.run('L’aperçu n’a pas pu être calculé.', async () => {
      const { version } = recurring;
      this.preview.set(await this.api.preview(recurring.id, { version, ...plan }));
    });
  }

  async save(): Promise<void> {
    const [plan, preview] = [this.plan(), this.preview()];
    if (!this.canSave() || plan === null || preview === null) {
      return;
    }
    const { version, updated, setAside, kept, blocking } = preview;
    const dates = [...updated, ...setAside, ...kept, ...blocking].map((date) => ({
      id: date.id,
      version: date.version,
    }));
    const done = await this.gesture.run('L’événement récurrent n’a pas pu être modifié.', () =>
      this.api.change(this.id(), { version, dates, ...plan }),
    );
    if (done) {
      this.notify.success('Événement récurrent modifié.');
      await this.router.navigate(['/folie-event/rendez-vous', this.id()]);
    } else {
      // Refusé : l'aperçu a pu se périmer. On le redemande avant de revalider.
      this.preview.set(null);
    }
  }
}
